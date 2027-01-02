// POST { document_id }
// Verifies the caller owns the document, answers 202, then extracts the text of the file (PDF,
// Word, PowerPoint, TXT or Markdown, by the extension of its storage path), asks the
// LLM for a summary + 5-question quiz, validates it, and ends the document READY or FAILED
// (FR-3.3 .. FR-3.8, NFR-8). The LLM runs after the response, never inside the request path.
// The course name, syllabus and earlier summaries go along as background (FR-3.18).
// Results are written with the service role: clients cannot update documents (see 0003).
// The text of each page is stored too (ADR 0009). For a READY lecture that has none, a call
// only extracts and stores it: no LLM call, no daily-limit slot, no change to the document.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { extractText, getDocumentProxy } from 'npm:unpdf@1.9.1';
import { ExtractError, extractPages } from '../_shared/extract.ts';
import {
  canProcess,
  DEFAULT_MAX_UPLOAD_MB,
  FILE_TYPES,
  fitPages,
  MAX_JOBS_PER_DAY,
  MAX_PROMPT_CHARS,
  MIN_TEXT_CHARS,
  type Status,
} from '../_shared/validate-doc.ts';
import { askLlm, courseContext, savePages } from '../_shared/summarize.ts';
import { BUSY } from '../_shared/provider.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'MethodNotAllowed' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const documentId: unknown = body?.document_id;
  if (typeof documentId !== 'string' || documentId === '') return json({ error: 'document_id required' }, 400);

  // Caller's own JWT: RLS decides whether this document is theirs.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: authErr } = await db.auth.getUser();
  if (authErr || !u.user) return json({ error: 'Unauthorized' }, 401);

  const { data: doc, error: docErr } = await db
    .from('documents')
    .select('id, storage_path, status, claimed_at, course_id, created_at, kind')
    .eq('id', documentId)
    .maybeSingle();
  if (docErr) return json({ error: 'DbError' }, 500);
  if (!doc) return json({ error: 'NotFound' }, 404);
  // Recordings go through process-recording.
  if (doc.kind !== 'PDF') return json({ error: 'NotAPdf' }, 400);

  if (doc.status === 'READY') {
    const { count, error } = await db
      .from('document_pages')
      .select('page_number', { count: 'exact', head: true })
      .eq('document_id', doc.id);
    if (error) return json({ error: 'DbError' }, 500);
    if (count) return json({ document_id: doc.id });
    EdgeRuntime.waitUntil(fillPages(adminClient(), doc.id, doc.storage_path));
    return json({ document_id: doc.id }, 202);
  }

  const now = new Date();
  if (!canProcess(doc.status as Status, doc.claimed_at, now)) return json({ error: 'AlreadyProcessing' }, 409);

  const baseUrl = Deno.env.get('LLM_BASE_URL');
  const apiKey = Deno.env.get('LLM_API_KEY');
  const model = Deno.env.get('LLM_MODEL');
  if (!baseUrl || !apiKey || !model) return json({ error: 'LlmNotConfigured' }, 500);

  const admin = adminClient();

  // FR-3.12: 20 runs per rolling 24 h, counted from document_jobs (it outlives deleted documents).
  // Record this run first, then count: parallel requests all see each other's rows, so the limit
  // fails closed instead of letting every one of them read "19" and pass.
  const { data: job, error: jobErr } = await admin
    .from('document_jobs')
    .insert({ user_id: u.user.id, document_id: doc.id })
    .select('id')
    .single();
  if (jobErr || !job) return json({ error: 'DbError' }, 500);
  const undoJob = () => admin.from('document_jobs').delete().eq('id', job.id);

  const since = new Date(now.getTime() - 86_400_000).toISOString();
  const { count, error: countErr } = await admin
    .from('document_jobs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', u.user.id)
    .gte('created_at', since);
  if (countErr) { await undoJob(); return json({ error: 'DbError' }, 500); }
  if ((count ?? 0) > MAX_JOBS_PER_DAY) { await undoJob(); return json({ error: 'RateLimited' }, 429); }

  // Compare-and-swap claim so two simultaneous requests cannot both run.
  const claimedAt = now.toISOString();
  let claim = admin
    .from('documents')
    .update({ status: 'PROCESSING', fail_reason: null, claimed_at: claimedAt })
    .eq('id', doc.id)
    .eq('status', doc.status);
  claim = doc.claimed_at === null ? claim.is('claimed_at', null) : claim.eq('claimed_at', doc.claimed_at);
  const { data: claimed, error: claimErr } = await claim.select('id');
  if (claimErr) { await undoJob(); return json({ error: 'DbError' }, 500); }
  if (!claimed || claimed.length === 0) { await undoJob(); return json({ error: 'AlreadyProcessing' }, 409); }

  const run = async () => {
    // Only the run that still owns the claim may write a result.
    const finish = (fields: Record<string, unknown>) =>
      admin.from('documents').update(fields).eq('id', doc.id).eq('claimed_at', claimedAt);
    const fail = (reason: string) => finish({ status: 'FAILED', fail_reason: reason });

    try {
      const read = await readPages(admin, doc.storage_path);
      if ('error' in read) return await fail(read.error);
      const text = read.pages.join(' ').replace(/\s+/g, ' ').trim();
      if (text.length < MIN_TEXT_CHARS) {
        return await fail('No readable text found. Scanned pages and pictures are not read.');
      }

      // The background counts against the same limit as the lecture text.
      const context = await courseContext(db, doc);
      const lectureText = fitPages(read.pages, MAX_PROMPT_CHARS - context.length);
      const result = await askLlm(lectureText, context, baseUrl, apiKey, model);
      if (result === BUSY) {
        await undoJob();
        return await fail('The AI service is busy. Try again in a minute.');
      }
      if (!result) return await fail('The AI could not produce a valid summary and quiz. Try again.');

      // Before READY, so a READY lecture normally has its pages. A failure here does not fail
      // the lecture: the next time it is opened, the pages are filled in.
      await savePages(admin, doc.id, read.pages);

      await finish({
        status: 'READY',
        fail_reason: null,
        page_count: read.pages.length,
        // The summary and quiz saw parts of a long lecture, not every word.
        sampled: read.pages.reduce((n, p) => n + p.length, 0) > MAX_PROMPT_CHARS - context.length,
        summary: result.summary,
        quiz: result.quiz,
      });
    } catch (e) {
      // Never log lecture text; the error name is enough to debug.
      console.error('process-document failed', doc.id, (e as Error)?.name);
      await fail('Processing failed. Try again.');
    }
  };

  EdgeRuntime.waitUntil(run());
  return json({ document_id: doc.id }, 202);
});

const adminClient = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
type Admin = ReturnType<typeof adminClient>;

// Downloads the file, checks it, and returns the text of each page, slide or section. The
// limits are re-checked every time: the owner can replace the stored file.
async function readPages(admin: Admin, path: string): Promise<{ pages: string[] } | { error: string }> {
  const file = await admin.storage.from('lectures').download(path);
  if (file.error || !file.data) return { error: 'The uploaded file could not be found.' };
  const maxMb = Number(Deno.env.get('MAX_UPLOAD_MB')) || DEFAULT_MAX_UPLOAD_MB;
  if (file.data.size > maxMb * 1024 * 1024) return { error: `The file is larger than ${maxMb} MB.` };
  const bytes = new Uint8Array(await file.data.arrayBuffer());
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  if (!FILE_TYPES.includes(ext)) return { error: 'This file type is not supported.' };
  if (ext !== 'pdf') {
    try {
      return { pages: await extractPages(ext, bytes) };
    } catch (e) {
      return { error: e instanceof ExtractError ? e.message : 'The file could not be read.' };
    }
  }
  // The client claims a type; check the file itself.
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') return { error: 'The file is not a PDF.' };
  try {
    return { pages: (await extractText(await getDocumentProxy(bytes), { mergePages: false })).text };
  } catch {
    return { error: 'The PDF could not be read.' };
  }
}

// Backfill for a lecture processed before pages were stored.
async function fillPages(admin: Admin, documentId: string, path: string): Promise<void> {
  try {
    const read = await readPages(admin, path);
    if ('error' in read) console.error('page backfill failed', documentId, read.error);
    else await savePages(admin, documentId, read.pages);
  } catch (e) {
    console.error('page backfill failed', documentId, (e as Error)?.name);
  }
}
