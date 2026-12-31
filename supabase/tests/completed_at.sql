-- Test for migration 0014 (completed_at). Rolls back.
-- Success: the last notice reads "ALL COMPLETION TIME TESTS PASSED".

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
  if ok is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@done.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@done.test');
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Course');

-- A row finished before 0014: done, with no recorded time.
alter table public.items disable trigger items_completed_at;
insert into public.items (id, user_id, course_id, type, title, due_at, done) values
  ('00000000-0000-0000-0000-0000000000e0', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Old', now(), true);
alter table public.items enable trigger items_completed_at;

select public._t_as('00000000-0000-0000-0000-0000000000a1');

-- ---- items --------------------------------------------------------------------------------
update public.items set title = 'Old, renamed' where id = '00000000-0000-0000-0000-0000000000e0';
select public._t_assert((select done and completed_at is null from public.items
  where id = '00000000-0000-0000-0000-0000000000e0'), 'an already finished row stays valid with no time');

insert into public.items (id, course_id, type, title, due_at, completed_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 'exam', 'Midterm',
   now() + interval '5 days', '2000-01-01');
select public._t_assert((select completed_at is null from public.items
  where id = '00000000-0000-0000-0000-0000000000e1'), 'a client time on an open item is dropped');
update public.items set done = true, completed_at = '2000-01-01' where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert((select completed_at = now() from public.items
  where id = '00000000-0000-0000-0000-0000000000e1'), 'marking an item done sets the database time');
update public.items set completed_at = '2000-01-01' where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert((select completed_at = now() from public.items
  where id = '00000000-0000-0000-0000-0000000000e1'), 'a client cannot change the time');
update public.items set done = false where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert((select completed_at is null from public.items
  where id = '00000000-0000-0000-0000-0000000000e1'), 'reopening an item clears the time');

-- ---- study sessions -----------------------------------------------------------------------
insert into public.study_sessions (id, exam_id, topic, starts_at, duration_minutes) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e1', 't', now(), 60);
update public.study_sessions set done = true where id = '00000000-0000-0000-0000-0000000000c1';
select public._t_assert((select completed_at = now() from public.study_sessions
  where id = '00000000-0000-0000-0000-0000000000c1'), 'ticking a session sets the time');
select public._t_assert(public._t_fails($q$update public.study_sessions set completed_at = '2000-01-01'$q$),
  'a client cannot write a session time');
update public.study_sessions set done = false where id = '00000000-0000-0000-0000-0000000000c1';
select public._t_assert((select completed_at is null from public.study_sessions
  where id = '00000000-0000-0000-0000-0000000000c1'), 'unticking a session clears the time');

-- ---- tasks --------------------------------------------------------------------------------
insert into public.group_projects (id, title, deadline)
  values ('00000000-0000-0000-0000-0000000000b1', 'Capstone', now() + interval '30 days');
select public.add_project_member('00000000-0000-0000-0000-0000000000b1', 'member@done.test');
insert into public.tasks (id, project_id, description, due_at, completed_at) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'task', now(), '2000-01-01');
select public._t_assert((select completed_at is null from public.tasks
  where id = '00000000-0000-0000-0000-0000000000f1'), 'a new task has no time');
update public.tasks set status = 'DONE' where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select completed_at = now() from public.tasks
  where id = '00000000-0000-0000-0000-0000000000f1'), 'DONE sets the time');
select public._t_assert(public._t_fails($q$update public.tasks set completed_at = '2000-01-01'$q$),
  'a client cannot write a task time');
update public.tasks set status = 'IN_PROGRESS' where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select completed_at is null from public.tasks
  where id = '00000000-0000-0000-0000-0000000000f1'), 'leaving DONE clears the time');
reset role;

-- now() is fixed inside a transaction, so plant an earlier time to prove it is kept.
alter table public.tasks disable trigger tasks_completed_at;
update public.tasks set status = 'DONE', completed_at = '2020-01-01Z'
  where id = '00000000-0000-0000-0000-0000000000f1';
alter table public.tasks enable trigger tasks_completed_at;
update public.tasks set status = 'DONE' where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select completed_at = '2020-01-01Z' from public.tasks
  where id = '00000000-0000-0000-0000-0000000000f1'), 'saving DONE again keeps the first time');

do $$ begin raise notice 'ALL COMPLETION TIME TESTS PASSED'; end $$;

rollback;
