-- Test for migration 0020 (reminders and notification settings). Rolls back.
-- Success: the last notice reads "ALL REMINDER TESTS PASSED".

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

create function public._t_count(u uuid, t text) returns integer language sql as $$
  select count(*)::int from public.notifications where user_id = u and type = t;
$$;

-- a1: has everything to be reminded about. a2: same, with three types switched off.
-- a3: one missed session and one overdue item, which is not yet "behind".
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'one@remind.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'two@remind.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'three@remind.test');
insert into public.courses (id, user_id, code, name, archived) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Course', false),
  ('00000000-0000-0000-0000-0000000000d9', '00000000-0000-0000-0000-0000000000a1', 'OLD', 'Archived', true),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a2', 'CS 2', 'Course', false),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000a3', 'CS 3', 'Course', false);

insert into public.items (id, user_id, course_id, type, title, due_at) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'exam', 'Soon', now() + interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'exam', 'Far', now() + interval '10 days'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Essay', now() + interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-0000000000d9', 'exam', 'Hidden', now() + interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-0000000000a2',
   '00000000-0000-0000-0000-0000000000d2', 'exam', 'Muted', now() + interval '2 days'),
  ('00000000-0000-0000-0000-0000000000e6', '00000000-0000-0000-0000-0000000000a3',
   '00000000-0000-0000-0000-0000000000d3', 'assignment', 'Late', now() - interval '1 day'),
  ('00000000-0000-0000-0000-0000000000e7', '00000000-0000-0000-0000-0000000000a3',
   '00000000-0000-0000-0000-0000000000d3', 'exam', 'Exam 3', now() + interval '10 days');

-- Three missed sessions each for a1 and a2 (one recent, two older), plus done and future ones.
insert into public.study_sessions (user_id, exam_id, topic, starts_at, duration_minutes, done)
select u::uuid, e::uuid, t, now() + s::interval, 60, d
from (values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000e2'),
             ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000e5')) as who(u, e),
     (values ('recent', '-3 hours', false), ('older', '-3 days', false), ('oldest', '-5 days', false),
             ('finished', '-4 hours', true), ('future', '3 hours', false)) as what(t, s, d);
insert into public.study_sessions (user_id, exam_id, topic, starts_at, duration_minutes) values
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000e7', 'one', now() - interval '2 hours', 60);

select public._t_as('00000000-0000-0000-0000-0000000000a2');
insert into public.notification_settings (exam_soon, missed_session, behind) values (false, false, false);
reset role;

select public.create_deadline_notifications();

select public._t_assert(public._t_count('00000000-0000-0000-0000-0000000000a1', 'EXAM_SOON') = 1,
  'only an open exam 1 to 3 days away in a live course is announced');
select public._t_assert(public._t_count('00000000-0000-0000-0000-0000000000a1', 'MISSED_SESSION') = 1,
  'only a session that ended unfinished in the last day is announced');
select public._t_assert(public._t_count('00000000-0000-0000-0000-0000000000a1', 'BEHIND') = 1,
  'three missed sessions in a week mean falling behind');
select public._t_assert((select message like '%3 unfinished study session(s) this week.'
  from public.notifications where user_id = '00000000-0000-0000-0000-0000000000a1' and type = 'BEHIND'),
  'the message counts only what is late');
select public._t_assert((select count(*) = 0 from public.notifications
  where user_id = '00000000-0000-0000-0000-0000000000a2'), 'switched off types are not created');
select public._t_assert(public._t_count('00000000-0000-0000-0000-0000000000a3', 'BEHIND') = 0,
  'one missed session and one overdue item are not yet behind');

select public._t_assert(public.create_reminder_notifications() = 0, 'a second run creates nothing');

insert into public.items (user_id, course_id, type, title, due_at) values
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000d3', 'assignment', 'Later still',
   now() - interval '2 days');
select public._t_assert(public.create_reminder_notifications() = 1
  and public._t_count('00000000-0000-0000-0000-0000000000a3', 'BEHIND') = 1,
  'two overdue items mean falling behind');

-- The switch covers the older types too.
update public.notification_settings set deadline = false, document_ready = false;
insert into public.items (user_id, course_id, type, title, due_at) values
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000d2', 'assignment', 'Tonight',
   now() + interval '3 hours');
select public._t_assert(public.create_deadline_notifications() = 0, 'deadline reminders can be switched off');

-- ---- client limits -------------------------------------------------------------------------
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert((select count(*) = 0 from public.notification_settings), 'settings are private');
select public._t_assert(public._t_fails($q$insert into public.notification_settings (user_id)
  values ('00000000-0000-0000-0000-0000000000a3')$q$), 'a student cannot write settings for another');
select public._t_assert(public._t_fails($q$select public.create_reminder_notifications()$q$),
  'a client cannot run the scan');
select public._t_assert(public._t_fails($q$insert into public.notifications (user_id, type, message)
  values (auth.uid(), 'BEHIND', 'x')$q$), 'a client cannot create notifications');

do $$ begin raise notice 'ALL REMINDER TESTS PASSED'; end $$;

rollback;
