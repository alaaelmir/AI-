-- Test for migration 0030 (mock exams). Rolls back.
-- Success: the last notice reads "ALL MOCK EXAM TESTS PASSED".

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'a@exam.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'b@exam.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0e1', '00000000-0000-0000-0000-0000000000e1', 'Algorithms', 'CS1');
insert into public.mock_exams (id, user_id, course_id) values
  ('00000000-0000-0000-0000-00000000ae01', '00000000-0000-0000-0000-0000000000e1',
   '00000000-0000-0000-0000-00000000c0e1');
insert into public.mock_exam_questions (id, exam_id, position, kind, prompt, choices, answer, explanation) values
  ('00000000-0000-0000-0000-00000000ae11', '00000000-0000-0000-0000-00000000ae01', 1, 'mcq',
   'What is a heap?', '["A tree","A list","A queue","A stack"]', 'A tree', 'A heap is a tree.');
insert into public.mock_exam_attempts (exam_id, user_id, score, total, report) values
  ('00000000-0000-0000-0000-00000000ae01', '00000000-0000-0000-0000-0000000000e1', 1, 1, '{"items":[]}');

select public._t_as('00000000-0000-0000-0000-0000000000e1');
select public._t_assert((select count(*) from public.mock_exams) = 1, 'owner reads own exam');
select public._t_assert((select prompt from public.mock_exam_questions) = 'What is a heap?', 'owner reads the prompt');
select public._t_assert(public._t_fails($q$select answer from public.mock_exam_questions$q$), 'owner cannot read the answer key');
select public._t_assert(public._t_fails($q$select explanation from public.mock_exam_questions$q$), 'owner cannot read the explanation before grading');
select public._t_assert((select score from public.mock_exam_attempts) = 1, 'owner reads own attempt');
select public._t_assert(public._t_fails($q$insert into public.mock_exams (course_id) values ('00000000-0000-0000-0000-00000000c0e1')$q$), 'owner cannot insert an exam');
select public._t_assert(public._t_fails($q$insert into public.mock_exam_attempts (exam_id, score, total, report) values ('00000000-0000-0000-0000-00000000ae01', 1, 1, '{}')$q$), 'owner cannot insert an attempt');
select public._t_assert(public._t_fails($q$select count(*) from public.mock_exam_runs$q$), 'owner cannot read run rows');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000e2');
select public._t_assert((select count(*) from public.mock_exams) = 0, 'other user reads no exams');
select public._t_assert((select count(*) from public.mock_exam_questions) = 0, 'other user reads no questions');
select public._t_assert((select count(*) from public.mock_exam_attempts) = 0, 'other user reads no attempts');
reset role;

delete from public.courses where id = '00000000-0000-0000-0000-00000000c0e1';
select public._t_assert((select count(*) from public.mock_exams) = 0, 'exams deleted with the course');
select public._t_assert((select count(*) from public.mock_exam_questions) = 0, 'questions deleted with the exam');

do $$ begin raise notice 'ALL MOCK EXAM TESTS PASSED'; end $$;

rollback;
