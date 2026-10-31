-- Test for migration 0008 (review fixes): profile email sync, document claim, quiz attempts,
-- and the atomic plan replacement. Run it whole in the Supabase SQL editor; it rolls back.
-- Success: the last notice reads "ALL REVIEW FIX TESTS PASSED".

begin;

create function public._t_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;

create function public._t_rows(q text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;

create function public._t_fails(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return true;
end $$;

create function public._t_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'old@fix.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'other@fix.test');

-- ---- profile email follows auth ----------------------------------------------------------
update auth.users set email = 'new@fix.test' where id = '00000000-0000-0000-0000-0000000000a1';
select public._t_assert((select email from public.profiles
  where id = '00000000-0000-0000-0000-0000000000a1') = 'new@fix.test', 'profile email is synced from auth');
update auth.users set raw_user_meta_data = '{"name":"Sam"}' where id = '00000000-0000-0000-0000-0000000000a1';
select public._t_assert((select name from public.profiles
  where id = '00000000-0000-0000-0000-0000000000a1') = 'Sam', 'profile name is still synced');

-- ---- documents: clients cannot seed claimed_at --------------------------------------------
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Course');
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_fails($q$insert into public.documents (course_id, title, storage_path, claimed_at)
  values ('00000000-0000-0000-0000-0000000000d1', 'x.pdf',
          '00000000-0000-0000-0000-0000000000a1/x.pdf', now() + interval '1 year')$q$),
  'a client cannot seed claimed_at');
select public._t_assert(public._t_rows($q$insert into public.documents (course_id, title, storage_path)
  values ('00000000-0000-0000-0000-0000000000d1', 'x.pdf',
          '00000000-0000-0000-0000-0000000000a1/x.pdf')$q$) = 1, 'a normal upload row is still accepted');
reset role;

-- ---- quiz attempts must match the quiz ----------------------------------------------------
insert into public.documents (id, user_id, course_id, title, storage_path, status, summary, quiz) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'ready.pdf', '00000000-0000-0000-0000-0000000000a1/r.pdf', 'READY', 's',
   '[{"question":"q","options":["a","b","c","d"],"correct_index":0},
     {"question":"q","options":["a","b","c","d"],"correct_index":1},
     {"question":"q","options":["a","b","c","d"],"correct_index":2},
     {"question":"q","options":["a","b","c","d"],"correct_index":3},
     {"question":"q","options":["a","b","c","d"],"correct_index":0}]');
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_rows($q$insert into public.quiz_attempts (document_id, answers, score, total)
  values ('00000000-0000-0000-0000-0000000000f1', '[0,1,2,3,0]', 5, 5)$q$) = 1, 'a matching attempt is accepted');
select public._t_assert(public._t_fails($q$insert into public.quiz_attempts (document_id, answers, score, total)
  values ('00000000-0000-0000-0000-0000000000f1', '[0]', 1, 1)$q$), 'a total that is not the quiz length is rejected');
select public._t_assert(public._t_fails($q$insert into public.quiz_attempts (document_id, answers, score, total)
  values ('00000000-0000-0000-0000-0000000000f1', '[0,1]', 5, 5)$q$), 'answers must have one entry per question');
select public._t_assert(public._t_fails($q$insert into public.quiz_attempts (document_id, answers, score, total)
  values ('00000000-0000-0000-0000-0000000000f1', '{}', 5, 5)$q$), 'answers must be an array');
reset role;

-- ---- atomic plan replacement --------------------------------------------------------------
insert into public.items (id, user_id, course_id, type, title, due_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'exam', 'Midterm', now() + interval '20 days');
insert into public.study_sessions (id, user_id, exam_id, topic, starts_at, duration_minutes, done) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 'old 1', now() + interval '1 day', 60, false),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 'old 2', now() + interval '2 days', 60, false),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e1', 'finished', now() - interval '1 day', 60, true);

select public._t_as('00000000-0000-0000-0000-0000000000a1');

select public._t_assert(public._t_fails($q$select public.replace_study_sessions(
  array['00000000-0000-0000-0000-0000000000e1']::uuid[],
  array['00000000-0000-0000-0000-0000000000c1']::uuid[],
  '[{"exam_id":"00000000-0000-0000-0000-0000000000e1","topic":"new","starts_at":"2030-01-01T10:00:00Z","duration_minutes":30}]'::jsonb)$q$),
  'refuses when the unfinished sessions are not the ones the plan was built from');
select public._t_assert((select count(*) from public.study_sessions) = 3, 'a refused replacement changes nothing');

-- Insert fails on the 2nd row (unknown exam) after the delete already ran: everything must roll back.
select public._t_assert(public._t_fails($q$select public.replace_study_sessions(
  array['00000000-0000-0000-0000-0000000000e1']::uuid[],
  array['00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c2']::uuid[],
  '[{"exam_id":"00000000-0000-0000-0000-0000000000e1","topic":"new","starts_at":"2030-01-01T10:00:00Z","duration_minutes":30},
    {"exam_id":"00000000-0000-0000-0000-0000000000ee","topic":"bad","starts_at":"2030-01-01T11:00:00Z","duration_minutes":30}]'::jsonb)$q$),
  'a failing insert aborts the replacement');
select public._t_assert((select count(*) from public.study_sessions where topic in ('old 1', 'old 2')) = 2,
  'the old sessions survive a failed replacement (no partial delete)');

select public._t_assert(public._t_rows($q$select public.replace_study_sessions(
  array['00000000-0000-0000-0000-0000000000e1']::uuid[],
  array['00000000-0000-0000-0000-0000000000c2','00000000-0000-0000-0000-0000000000c1']::uuid[],
  '[{"exam_id":"00000000-0000-0000-0000-0000000000e1","topic":"new","starts_at":"2030-01-01T10:00:00Z","duration_minutes":30}]'::jsonb)$q$) = 1,
  'a matching replacement succeeds (expected ids may be in any order)');
select public._t_assert(
  (select count(*) from public.study_sessions where topic = 'new') = 1 and
  (select count(*) from public.study_sessions where topic in ('old 1', 'old 2')) = 0 and
  (select count(*) from public.study_sessions where topic = 'finished') = 1,
  'unfinished sessions are replaced and finished ones are kept');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert(public._t_fails($q$select public.replace_study_sessions(
  array['00000000-0000-0000-0000-0000000000e1']::uuid[], '{}'::uuid[],
  '[{"exam_id":"00000000-0000-0000-0000-0000000000e1","topic":"hijack","starts_at":"2030-01-01T10:00:00Z","duration_minutes":30}]'::jsonb)$q$),
  'another student cannot add sessions to someone else''s exam');
reset role;
select public._t_assert((select count(*) from public.study_sessions where topic = 'hijack') = 0, 'nothing was inserted');

do $$ begin raise notice 'ALL REVIEW FIX TESTS PASSED'; end $$;

rollback;
