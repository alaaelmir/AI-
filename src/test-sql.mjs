// Runs every ../supabase/tests/*.sql against a throwaway in-memory Postgres (PGlite).
//   npm run test:sql      (from src/)
// It lives in src/ so it can import PGlite from this package's node_modules.
// Each test file gets a fresh database with all migrations applied, and must end by raising the
// notice "ALL ... PASSED". A raised exception or a missing notice fails the run (exit 1).
//
// PGlite is not Supabase: `auth` and `storage` are minimal stubs below, and the pg_cron
// migration is skipped. Treat a pass here as strong evidence, not proof; run the same files in
// the Supabase SQL editor after changing policies.
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const supabaseDir = join(here, '..', 'supabase');
const migrationsDir = join(supabaseDir, 'migrations');
const testsDir = join(supabaseDir, 'tests');

const STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create schema storage;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (name text, bucket_id text);
  alter table storage.objects enable row level security;
  create function storage.foldername(n text) returns text[] language sql immutable as $$
    select (string_to_array(n, '/'))[1:array_length(string_to_array(n, '/'), 1) - 1] $$;
  grant usage on schema public, auth to authenticated, anon;
  grant execute on function auth.uid() to authenticated, anon;
  -- Supabase grants new tables to these roles by default; RLS and later revokes narrow it.
  alter default privileges in schema public grant all on tables to authenticated;
`;

const migrations = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => ({ name: f, sql: readFileSync(join(migrationsDir, f), 'utf8') }))
  .filter((m) => !/pg_cron/.test(m.sql));

// Supabase identifies a migration by its number alone, so two files with one number break the deploy.
const numbers = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).map((f) => f.split('_')[0]);
const repeated = numbers.filter((n, i) => numbers.indexOf(n) !== i);
if (repeated.length) {
  console.log(`FAIL duplicate migration number: ${repeated.join(', ')}`);
  process.exit(1);
}

const tests = readdirSync(testsDir).filter((f) => f.endsWith('.sql')).sort();
if (tests.length === 0) {
  console.error('no SQL tests found');
  process.exitCode = 1;
}

let failed = 0;
for (const file of tests) {
  const db = new PGlite();
  const notices = [];
  try {
    await db.exec(STUBS);
    for (const m of migrations) await db.exec(m.sql);
    await db.exec(readFileSync(join(testsDir, file), 'utf8'), { onNotice: (n) => notices.push(n.message) });
    const passed = notices.some((n) => /^ALL .* PASSED$/.test(n));
    const checks = notices.filter((n) => n.startsWith('ok: ')).length;
    if (!passed) throw new Error('script finished without its "ALL ... PASSED" notice');
    console.log(`PASS ${file} (${checks} assertions)`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${file}: ${e.message}`);
    for (const n of notices.slice(-3)) console.log(`  last: ${n}`);
  } finally {
    await db.close();
  }
}
// exitCode (not process.exit) lets PGlite's handles close cleanly on Windows.
process.exitCode = failed === 0 ? 0 : 1;
