// Measures NFR-1, NFR-2 and NFR-3 against the deployed Supabase project, using the dedicated
// E2E test account (E2E_EMAIL / E2E_PASSWORD). Run from src/:  npm run perf
//
//   NFR-1  standard reads: p95 < 500 ms          (one client, then a few clients in parallel)
//   NFR-2  upload request returns in < 2 s       (document row + PDF to storage, then process-document's 202)
//   NFR-3  20-page PDF reaches READY/FAILED < 2 min
//
// Prints a markdown table you can paste into docs/requirements.md section 12.2. Everything it
// creates is deleted at the end. It uses one document job of the daily limit (20) and one LLM call.
// Optional env: PERF_READS (default 30), PERF_PARALLEL (default 10), PERF_PAGES (default 20).
import { createClient } from '@supabase/supabase-js';
import { ANON_KEY, E2E_EMAIL, E2E_PASSWORD, SUPABASE_URL } from './env.mjs';
import { makePdf } from './pdf.mjs';

const READS = Number(process.env.PERF_READS ?? 30);
const PARALLEL = Number(process.env.PERF_PARALLEL ?? 10);
const PAGES = Number(process.env.PERF_PAGES ?? 20);
const PREFIX = 'E2E ';
const T = { readP95Ms: 500, uploadMs: 2000, pdfMs: 120_000 };

const db = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const ms = (v) => `${Math.round(v)} ms`;
const rows = [];
let missed = 0;
function record(id, target, measured, ok, note = '') {
  rows.push({ id, target, measured, ok, note });
  if (!ok) missed++;
  console.log(`${ok ? 'MET   ' : 'MISSED'}  ${id}: ${measured} (target ${target})${note ? ` - ${note}` : ''}`);
}

async function timed(fn) {
  const t = now();
  const r = await fn();
  return [now() - t, r];
}

const READ_QUERIES = {
  courses: () => db.from('courses').select('id, code, name'),
  items: () => db.from('items').select('id, course_id, type, title, due_at, done').order('due_at'),
  study_sessions: () => db.from('study_sessions').select('id, exam_id, topic, starts_at, done'),
  documents: () => db.from('documents').select('id, course_id, title, status, created_at'),
};

let storagePaths = [];
async function cleanup() {
  if (storagePaths.length) await db.storage.from('lectures').remove(storagePaths);
  await db.from('courses').delete().like('code', `${PREFIX}%`); // cascades to items, sessions, documents
}

try {
  const { data: login, error } = await db.auth.signInWithPassword({ email: E2E_EMAIL, password: E2E_PASSWORD });
  if (error) throw new Error(`login failed: ${error.message}`);
  const token = login.session.access_token;
  const userId = login.user.id;
  await cleanup();

  // Some data, so reads are not against empty tables.
  const course = await db.from('courses').insert({ code: `${PREFIX}perf-${Date.now()}`, name: 'Perf test course' }).select('id').single();
  if (course.error) throw new Error(`add course: ${course.error.message}`);
  const due = (d) => new Date(Date.now() + d * 24 * 3600 * 1000).toISOString();
  const seeded = await db.from('items').insert(
    Array.from({ length: 20 }, (_, i) => ({
      course_id: course.data.id, type: i % 2 ? 'exam' : 'assignment', title: `E2E item ${i + 1}`, due_at: due(i + 1),
      ...(i % 2 ? { duration_min: 60 } : { est_hours: 2, weight: 10 }),
    })),
  );
  if (seeded.error) throw new Error(`seed items: ${seeded.error.message}`);

  // NFR-1: reads.
  console.log(`\nNFR-1: ${READS} sequential reads per table, then ${PARALLEL} in parallel x ${READS}`);
  for (const [, q] of Object.entries(READ_QUERIES)) for (let i = 0; i < 3; i++) await q(); // warm-up
  const seq = [];
  for (const [name, q] of Object.entries(READ_QUERIES)) {
    const t = [];
    for (let i = 0; i < READS; i++) {
      const [d, r] = await timed(q);
      if (r.error) throw new Error(`read ${name}: ${r.error.message}`);
      t.push(d);
    }
    seq.push(...t);
    console.log(`  ${name.padEnd(15)} p50 ${ms(pct(t, 50))}  p95 ${ms(pct(t, 95))}  max ${ms(Math.max(...t))}`);
  }
  record('NFR-1 (sequential)', `p95 < ${T.readP95Ms} ms`, `p95 ${ms(pct(seq, 95))}, p50 ${ms(pct(seq, 50))}, ${seq.length} reads`, pct(seq, 95) < T.readP95Ms);
  const par = [];
  const queries = Object.values(READ_QUERIES);
  for (let round = 0; round < READS; round++) {
    const batch = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => timed(queries[i % queries.length])));
    par.push(...batch.map(([d]) => d));
  }
  record(`NFR-1 (${PARALLEL} in parallel)`, `p95 < ${T.readP95Ms} ms`, `p95 ${ms(pct(par, 95))}, p50 ${ms(pct(par, 50))}, ${par.length} reads`, pct(par, 95) < T.readP95Ms,
    'one account, not ~100 users');

  // NFR-2: upload request time. Row + storage put, several times (no processing), then the real one.
  const pdf = makePdf(PAGES, 22);
  console.log(`\nNFR-2: uploading a ${PAGES}-page PDF (${Math.round(pdf.bytes.length / 1024)} KB, ${pdf.textChars} text characters)`);
  const ups = [];
  for (let i = 0; i < 5; i++) {
    const path = `${userId}/perf-${Date.now()}-${i}.pdf`;
    storagePaths.push(path);
    const [d] = await timed(async () => {
      const row = await db.from('documents').insert({ course_id: course.data.id, title: `E2E perf ${i}`, storage_path: path }).select('id').single();
      if (row.error) throw new Error(`insert document: ${row.error.message}`);
      const up = await db.storage.from('lectures').upload(path, pdf.bytes, { contentType: 'application/pdf' });
      if (up.error) throw new Error(`upload: ${up.error.message}`);
    });
    ups.push(d);
  }
  const mainPath = `${userId}/perf-main-${Date.now()}.pdf`;
  storagePaths.push(mainPath);
  const [mainUpMs, doc] = await timed(async () => {
    const row = await db.from('documents').insert({ course_id: course.data.id, title: 'E2E perf lecture', storage_path: mainPath }).select('id').single();
    if (row.error) throw new Error(`insert document: ${row.error.message}`);
    const up = await db.storage.from('lectures').upload(mainPath, pdf.bytes, { contentType: 'application/pdf' });
    if (up.error) throw new Error(`upload: ${up.error.message}`);
    return row.data;
  });
  ups.push(mainUpMs);
  const tProc = now();
  const res = await fetch(`${SUPABASE_URL}/functions/v1/process-document`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: ANON_KEY, Authorization: `Bearer ${token}` },
    body: JSON.stringify({ document_id: doc.id }),
  });
  const ackMs = now() - tProc;
  const ackJson = await res.json().catch(() => null);
  console.log(`  upload (row + storage) p50 ${ms(pct(ups, 50))}  max ${ms(Math.max(...ups))};  process-document answered ${res.status} in ${ms(ackMs)}`);
  record('NFR-2', `< ${T.uploadMs} ms`, `upload max ${ms(Math.max(...ups))} (p50 ${ms(pct(ups, 50))}), process-document ${res.status} in ${ms(ackMs)}`,
    Math.max(...ups) < T.uploadMs && res.status === 202 && ackMs < T.uploadMs);

  // NFR-3: time from the 202 until the document leaves PROCESSING.
  if (res.status !== 202) {
    console.log(`  NFR-3 not measured: process-document answered ${res.status} ${JSON.stringify(ackJson)}`);
    missed++;
    rows.push({ id: 'NFR-3', target: '< 2 min', measured: `not measured (process-document ${res.status} ${ackJson?.error ?? ''})`, ok: false, note: '' });
  } else {
    let row;
    do {
      await sleep(1000);
      row = (await db.from('documents').select('status, fail_reason').eq('id', doc.id).single()).data;
    } while (row?.status === 'PROCESSING' && now() - tProc < 5 * 60_000);
    const total = now() - tProc;
    record('NFR-3', '< 2 min to READY or FAILED', `${(total / 1000).toFixed(1)} s, ended ${row?.status}${row?.fail_reason ? ` (${row.fail_reason})` : ''}`,
      total < T.pdfMs && row?.status === 'READY', `${PAGES} pages`);
  }
} catch (e) {
  console.error(`ERROR  ${e.message}`);
  missed++;
} finally {
  await cleanup().catch((e) => console.log(`WARN  cleanup failed: ${e.message}`));
  await db.auth.signOut();
}

console.log(`\nMeasured on ${new Date().toISOString().slice(0, 10)} against ${new URL(SUPABASE_URL).host}, from one machine over the public internet.\n`);
console.log('| ID | Target | Measured | Result |\n| --- | --- | --- | --- |');
for (const r of rows) console.log(`| ${r.id} | ${r.target} | ${r.measured}${r.note ? ` (${r.note})` : ''} | ${r.ok ? 'Met' : 'MISSED'} |`);
console.log(missed ? `\n${missed} target(s) missed or failed: open one issue per missed target.` : '\nAll targets met.');
process.exit(missed ? 1 : 0);
