// End-to-end check of the Edge Functions against the deployed Supabase project, using the
// dedicated E2E test account (E2E_EMAIL / E2E_PASSWORD). Run from src/:  npm run test:e2e:functions
//
// Flow: login -> add course + exam -> generate-plan -> reschedule-session -> upload PDF ->
// process-document (202) -> READY -> quiz. Everything it creates is deleted at the end.
// Plan and PDF steps call the real LLM; if the project has no LLM_* secrets they are SKIPPED.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, E2E_EMAIL, E2E_PASSWORD, SUPABASE_URL } from './env.mjs';

const PREFIX = 'E2E ';
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures++;
};
const skip = (name, why) => console.log(`SKIP  ${name} (${why})`);

const db = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

async function call(fn, body, token) {
  const headers = { 'Content-Type': 'application/json', apikey: ANON_KEY };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${fn}`, { method: 'POST', headers, body: JSON.stringify(body) });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

// A tiny valid single-page PDF with enough text to pass the "not scanned" check (200+ chars).
function makePdf() {
  const sentence = 'Photosynthesis converts light energy into chemical energy stored in glucose molecules. ';
  const lines = Array.from({ length: 6 }, (_, i) => `(${sentence}Part ${i + 1}.) Tj 0 -16 Td`).join('\n');
  const stream = `BT /F1 11 Tf 40 760 Td\n${lines}\nET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

let userId;
let courseId;
let storagePath;

async function cleanup() {
  if (storagePath) await db.storage.from('lectures').remove([storagePath]);
  // Deleting a course cascades to its items, study sessions and documents.
  await db.from('courses').delete().like('code', `${PREFIX}%`);
}

try {
  // 1. Login with the dedicated test account.
  const { data: login, error: loginErr } = await db.auth.signInWithPassword({ email: E2E_EMAIL, password: E2E_PASSWORD });
  check('login with test account', !loginErr && !!login.session, loginErr?.message);
  if (loginErr) throw new Error('cannot continue without a session');
  const token = login.session.access_token;
  userId = login.user.id;

  await cleanup(); // leftovers from an interrupted earlier run

  // 2. Every function must reject a missing token and a bad body.
  for (const fn of ['generate-plan', 'process-document', 'reschedule-session']) {
    const noAuth = await call(fn, {});
    check(`${fn}: no token -> 401`, noAuth.status === 401, `got ${noAuth.status}`);
    const badBody = await call(fn, {}, token);
    check(`${fn}: empty body -> 400`, badBody.status === 400, `got ${badBody.status}`);
  }
  const notMine = await call('process-document', { document_id: randomUUID() }, token);
  check('process-document: unknown document -> 404', notMine.status === 404, `got ${notMine.status}`);
  const noSession = await call('reschedule-session', { session_id: randomUUID(), starts_at: new Date().toISOString() }, token);
  check('reschedule-session: unknown session -> 404', noSession.status === 404, `got ${noSession.status}`);

  // 3. Add a course and an exam.
  const course = await db.from('courses').insert({ code: `${PREFIX}${Date.now()}`, name: 'E2E test course' }).select('id').single();
  check('add course', !course.error, course.error?.message);
  courseId = course.data?.id;
  const due = new Date(Date.now() + 10 * 24 * 3600 * 1000);
  const exam = await db.from('items').insert({
    course_id: courseId, type: 'exam', title: 'E2E exam', due_at: due.toISOString(), duration_min: 90, topics: 'Photosynthesis',
  }).select('id').single();
  check('add exam', !exam.error, exam.error?.message);

  // 4. generate-plan, then reschedule-session on one of its sessions.
  const plan = await call('generate-plan', { exam_ids: [exam.data.id], weekly_hours: 5 }, token);
  if (plan.status === 500 && plan.json?.error === 'LlmNotConfigured') {
    skip('generate-plan / reschedule-session', 'LLM_* secrets are not set on the project');
  } else {
    check('generate-plan -> 200 with sessions', plan.status === 200 && plan.json?.sessions?.length > 0, `got ${plan.status} ${plan.json?.reason ?? ''}`);
    const { data: sessions } = await db.from('study_sessions').select('id, starts_at').eq('exam_id', exam.data.id).order('starts_at');
    check('plan sessions are saved in the database', (sessions?.length ?? 0) > 0);
    if (sessions?.length) {
      const moved = new Date(new Date(sessions[0].starts_at).getTime() + 24 * 3600 * 1000).toISOString();
      const r = await call('reschedule-session', { session_id: sessions[0].id, starts_at: moved }, token);
      check('reschedule-session -> 200 or 422 (rule rejection)', r.status === 200 || r.status === 422, `got ${r.status}`);
    }
  }

  // 5. Upload a PDF, process it, wait for READY, check the quiz.
  storagePath = `${userId}/e2e-${Date.now()}.pdf`;
  const doc = await db.from('documents').insert({ course_id: courseId, title: 'E2E lecture', storage_path: storagePath }).select('id').single();
  check('add document row', !doc.error, doc.error?.message);
  const up = await db.storage.from('lectures').upload(storagePath, makePdf(), { contentType: 'application/pdf' });
  check('upload PDF to storage', !up.error, up.error?.message);
  const proc = await call('process-document', { document_id: doc.data.id }, token);
  if (proc.status === 500 && proc.json?.error === 'LlmNotConfigured') {
    skip('process-document / quiz', 'LLM_* secrets are not set on the project');
  } else {
    check('process-document -> 202', proc.status === 202, `got ${proc.status}`);
    let row;
    for (let i = 0; i < 40; i++) {
      row = (await db.from('documents').select('status, fail_reason, summary, quiz').eq('id', doc.data.id).single()).data;
      if (row?.status !== 'PROCESSING') break;
      await new Promise((r) => setTimeout(r, 3000));
    }
    check('document reaches READY', row?.status === 'READY', `status ${row?.status} ${row?.fail_reason ?? ''}`);
    check('summary and 5-question quiz are saved', !!row?.summary && Array.isArray(row?.quiz) && row.quiz.length === 5);
  }
} catch (e) {
  check('script ran to the end', false, e.message);
} finally {
  await cleanup().catch((e) => console.log(`WARN  cleanup failed: ${e.message}`));
  await db.auth.signOut();
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll function checks passed');
process.exit(failures ? 1 : 0);
