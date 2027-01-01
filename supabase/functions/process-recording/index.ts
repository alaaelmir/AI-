// POST { document_id }
// Turns a lecture recording into notes (ADR 0013). Verifies the caller owns the document, answers
// 202, then has Groq Whisper transcribe the audio from a short-lived signed URL (the function
// never loads it), stores the transcript like page text, deletes the audio, and writes the summary
// and quiz. A retry after the transcript was saved does not transcribe again.
// Never log the transcript or the signed URL.
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  canProcess,
  MAX_JOBS_PER_DAY,
  MAX_PROMPT_CHARS,
  MIN_TEXT_CHARS,
  type Status,
} from '../_shared/validate-doc.ts';
import { readTranscript, sampleParts, splitTranscript } from '../_shared/recording.ts';
import { askLlm, courseContext, savePages } from '../_shared/summarize.ts';
import { BUSY } from '../_shared/provider.ts';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const LIMITS: Record<string, string> = {
  RateLimited: 'Daily limit reached (2 recordings). Try again tomorrow.',
  TooManyAttempts: 'This recording failed too many times. Delete it and record again.',
};

const adminClient = () => createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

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
  if (doc.kind !== 'AUDIO') return json({ error: 'NotARecording' }, 400);
  if (doc.status === 'READY') return json({ document_id: doc.id });

  const now = new Date();
  if (!canProcess(doc.status as Status, doc.claimed_at, now)) return json({ error: 'AlreadyProcessing' }, 409);

  const baseUrl = Deno.env.get('LLM_BASE_URL')?.replace(/\/$/, '');
  const apiKey = Deno.env.get('LLM_API_KEY');
  const model = Deno.env.get('LLM_MODEL');
  const transcribeModel = Deno.env.get('TRANSCRIBE_MODEL') ?? 'whisper-large-v3-turbo';
  if (!baseUrl || !apiKey || !model) return json({ error: 'LlmNotConfigured' }, 500);

  const admin = adminClient();

  // Shares the 20 runs per rolling 24 h of FR-3.12. Record first, then count, so it fails closed.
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
    const removeAudio = async () => {
      const { error } = await admin.storage.from('recordings').remove([doc.storage_path]);
      if (error) console.error('removing audio failed', doc.id);
    };

    try {
      const saved = await admin
        .from('document_pages').select('text').eq('document_id', doc.id).order('page_number');
      if (saved.error) return await fail('Processing failed. Try again.');
      let parts: string[] = saved.data.map((p) => p.text);

      if (parts.length === 0) {
        // 2 recordings a day and 3 attempts each, counted only when audio is sent to Groq.
        const slot = await admin.rpc('claim_recording_run', { p_user: u.user.id, p_document: doc.id });
        if (slot.error) return await fail(LIMITS[slot.error.message] ?? 'Processing failed. Try again.');

        const url = await admin.storage.from('recordings').createSignedUrl(doc.storage_path, 300);
        if (url.error || !url.data) return await fail('The uploaded recording could not be found.');

        const transcript = await transcribe(url.data.signedUrl, baseUrl, apiKey, transcribeModel);
        if ('error' in transcript) return await fail(transcript.error);
        if (transcript.text.trim().length < MIN_TEXT_CHARS) {
          return await fail('Not enough speech was found in the recording.');
        }
        parts = splitTranscript(transcript.text);
        if (!(await savePages(admin, doc.id, parts))) return await fail('Processing failed. Try again.');
      }

      // The transcript is saved, so the audio is not needed any more.
      await removeAudio();

      const context = await courseContext(db, doc);
      const { text, sampled } = sampleParts(parts, MAX_PROMPT_CHARS - context.length);
      const result = await askLlm(text, context, baseUrl, apiKey, model);
      if (result === BUSY) {
        await undoJob();
        return await fail('The AI service is busy. Try again in a minute.');
      }
      if (!result) return await fail('The AI could not produce a valid summary and quiz. Try again.');

      await finish({
        status: 'READY',
        fail_reason: null,
        sampled,
        summary: result.summary,
        quiz: result.quiz,
      });
    } catch (e) {
      console.error('process-recording failed', doc.id, (e as Error)?.name);
      await fail('Processing failed. Try again.');
    }
  };

  EdgeRuntime.waitUntil(run());
  return json({ document_id: doc.id }, 202);
});

// One attempt only: every call counts against the team's hourly audio limit at Groq.
async function transcribe(
  audioUrl: string,
  baseUrl: string,
  apiKey: string,
  model: string,
): Promise<{ text: string } | { error: string }> {
  const form = new FormData();
  form.set('url', audioUrl);
  form.set('model', model);
  form.set('response_format', 'verbose_json');
  try {
    const res = await fetch(`${baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 429) return { error: 'The transcription service is busy. Try again in an hour.' };
    if (!res.ok) {
      console.error('transcription refused', res.status);
      return { error: 'The recording could not be transcribed. Try again.' };
    }
    return readTranscript(await res.json());
  } catch {
    return { error: 'The recording could not be transcribed. Try again.' };
  }
}
