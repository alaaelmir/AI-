-- Test for migration 0012 (server-side quiz scoring). Rolls back.
-- Success: the last notice reads "ALL QUIZ SCORE TESTS PASSED".

begin;

create function public._t_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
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

-- Inserts an attempt as the current role and returns "score/total" as stored.
create function public._t_score(a jsonb) returns text language sql as $$
  insert into public.quiz_attempts (document_id, answers)
  values ('00000000-0000-0000-0000-0000000000f1', a)
  returning score || '/' || total
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@quiz.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'other@quiz.test');
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Course');
insert into public.documents (id, user_id, course_id, title, storage_path, status, summary, quiz) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'ready.pdf', '00000000-0000-0000-0000-0000000000a1/r.pdf', 'READY', 's',
   '[{"question":"q","options":["a","b","c","d"],"correct_index":0},
     {"question":"q","options":["a","b","c","d"],"correct_index":1},
     {"question":"q","options":["a","b","c","d"],"correct_index":2}]');

-- An attempt from before 0012, whose client-sent score does not match its answers.
alter table public.quiz_attempts disable trigger quiz_attempts_score;
insert into public.quiz_attempts (id, user_id, document_id, answers, score, total) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000f1', '[3,3,3]', 3, 3);
alter table public.quiz_attempts enable trigger quiz_attempts_score;

select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_score('[0,1,2]') = '3/3', 'all correct answers score full marks');
select public._t_assert(public._t_score('[0,3,2]') = '2/3', 'a wrong answer is not counted');
select public._t_assert(public._t_score('[null,"1",3]') = '0/3', 'blank, text and wrong answers score nothing');
select public._t_assert(public._t_fails($q$select public._t_score('[0]')$q$), 'too few answers are rejected');
select public._t_assert(public._t_fails($q$select public._t_score('{}')$q$), 'answers must be an array');
select public._t_assert(public._t_fails($q$insert into public.quiz_attempts (document_id, answers, score, total)
  values ('00000000-0000-0000-0000-0000000000f1', '[3,3,3]', 3, 3)$q$), 'a client cannot send its own score');
select public._t_assert((select score = 3 and total = 3 from public.quiz_attempts
  where id = '00000000-0000-0000-0000-0000000000b1'), 'an old attempt is still readable and unchanged');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert(public._t_fails($q$select public._t_score('[0,1,2]')$q$),
  'another student cannot score against this quiz');
reset role;

do $$ begin raise notice 'ALL QUIZ SCORE TESTS PASSED'; end $$;

rollback;
