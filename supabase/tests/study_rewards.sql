-- Test for migration 0019 (XP and reward settings). Rolls back.
-- Success: the last notice reads "ALL STUDY REWARD TESTS PASSED".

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

create function public._t_xp() returns integer language sql as $$
  select coalesce(sum(points), 0)::int from public.xp_events;
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@xp.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@xp.test');
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Course');
insert into public.documents (id, user_id, course_id, title, storage_path, status, quiz) values
  ('00000000-0000-0000-0000-0000000000b9', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'Lecture', '00000000-0000-0000-0000-0000000000a1/x.pdf', 'READY',
   '[{"question":"q","options":["a","b","c","d"],"correct_index":0}]');

select public._t_as('00000000-0000-0000-0000-0000000000a1');

-- ---- points come from finished work, once --------------------------------------------------
insert into public.items (id, course_id, type, title, due_at, done) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000d1', 'exam', 'Midterm',
   now() + interval '5 days', false),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Born done',
   now(), true);
select public._t_assert(public._t_xp() = 0, 'a row created already finished earns nothing');

update public.items set done = true where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert(public._t_xp() = 20, 'finishing an exam earns 20');
update public.items set done = false where id = '00000000-0000-0000-0000-0000000000e1';
update public.items set done = true where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert(public._t_xp() = 20, 'unticking and ticking again earns nothing more');

insert into public.study_sessions (id, exam_id, topic, starts_at, duration_minutes) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000e1', 't', now(), 60);
update public.study_sessions set done = true where id = '00000000-0000-0000-0000-0000000000c1';
select public._t_assert(public._t_xp() = 30, 'finishing a session earns 10');

insert into public.quiz_attempts (document_id, answers) values ('00000000-0000-0000-0000-0000000000b9', '[1]');
insert into public.quiz_attempts (document_id, answers) values ('00000000-0000-0000-0000-0000000000b9', '[0]');
select public._t_assert(public._t_xp() = 40, 'a lecture quiz earns 10 the first time only');

delete from public.items where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert(public._t_xp() = 40, 'deleting finished work keeps its points');

-- ---- clients cannot write points -----------------------------------------------------------
select public._t_assert(public._t_fails($q$insert into public.xp_events (user_id, kind, source_id, points)
  values (auth.uid(), 'item', gen_random_uuid(), 999)$q$), 'a client cannot insert points');
select public._t_assert(public._t_fails($q$update public.xp_events set points = 999$q$),
  'a client cannot change points');
select public._t_assert(public._t_fails($q$delete from public.xp_events$q$), 'a client cannot delete points');
select public._t_assert(public._t_fails($q$select public.award_xp(auth.uid(), 'item', gen_random_uuid(), 999)$q$),
  'a client cannot call the award function');

-- ---- group tasks go to the assignee --------------------------------------------------------
insert into public.group_projects (id, title, deadline)
  values ('00000000-0000-0000-0000-0000000000b1', 'Capstone', now() + interval '30 days');
select public.add_project_member('00000000-0000-0000-0000-0000000000b1', 'member@xp.test');
insert into public.tasks (id, project_id, description, due_at, assignee_id) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000b1', 'theirs', now(),
   '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000b1', 'nobody', now(), null);
update public.tasks set status = 'DONE';
select public._t_assert(public._t_xp() = 40, 'the owner earns nothing for another or unassigned task');

reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert(public._t_xp() = 15, 'the assignee earns 15 and sees only their own points');

-- ---- switching rewards off -----------------------------------------------------------------
insert into public.reward_settings (enabled) values (false);
reset role;
update public.tasks set status = 'TODO';
update public.tasks set assignee_id = '00000000-0000-0000-0000-0000000000a2';
select public._t_as('00000000-0000-0000-0000-0000000000a2');
update public.tasks set status = 'DONE' where id = '00000000-0000-0000-0000-0000000000f2';
select public._t_assert(public._t_xp() = 15, 'nothing is recorded while rewards are off');
update public.reward_settings set enabled = true, weekly_goal = 200;
select public._t_assert(public._t_fails($q$update public.reward_settings set weekly_goal = 5$q$),
  'the weekly goal has limits');
select public._t_assert(public._t_fails($q$insert into public.reward_settings (user_id)
  values ('00000000-0000-0000-0000-0000000000a1')$q$), 'a student cannot write settings for another');

reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert((select count(*) = 0 from public.reward_settings), 'settings are private');

do $$ begin raise notice 'ALL STUDY REWARD TESTS PASSED'; end $$;

rollback;
