-- Test for migration 0006 (notifications): producers, dedupe, and who can read/change what.
-- Run it whole in the Supabase SQL editor. It creates fake users inside one transaction that
-- ends with ROLLBACK, so nothing is left behind.
-- Success: the last notice reads "ALL NOTIFICATION TESTS PASSED". Failure: an exception naming the case.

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
  ('00000000-0000-0000-0000-0000000000a1', 'sam@notif.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'lee@notif.test');
update public.profiles set name = 'Sam' where id = '00000000-0000-0000-0000-0000000000a1';

-- ---- deadlines (FR-1.7) -----------------------------------------------------------------
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a1', 'CS 1', 'Live'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000a1', 'CS 2', 'Old');
update public.courses set archived = true where id = '00000000-0000-0000-0000-0000000000d2';

insert into public.items (id, user_id, course_id, type, title, due_at, done) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Soon',     now() + interval '10 hours', false),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'exam',       'Midterm',  now() + interval '23 hours', false),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Finished', now() + interval '5 hours',  true),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Later',    now() + interval '30 hours', false),
  ('00000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d1', 'assignment', 'Overdue',  now() - interval '1 hour',   false),
  ('00000000-0000-0000-0000-0000000000e6', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000d2', 'assignment', 'Archived', now() + interval '5 hours',  false);

select public._t_assert(public.create_deadline_notifications() = 2,
  'notifies open items due within 24h (assignment + exam) and nothing else');
select public._t_assert((select count(*) from public.notifications where type = 'DEADLINE') = 2 and
  (select count(*) from public.notifications where message like '%Finished%' or message like '%Later%'
     or message like '%Overdue%' or message like '%Archived%') = 0,
  'skips done, later than 24h, overdue, and archived-course items');
select public._t_assert(public.create_deadline_notifications() = 0, 'a second run creates nothing (dedupe)');
update public.items set due_at = now() + interval '20 hours' where id = '00000000-0000-0000-0000-0000000000e4';
update public.items set due_at = now() + interval '11 hours' where id = '00000000-0000-0000-0000-0000000000e1';
select public._t_assert(public.create_deadline_notifications() = 2,
  'a later item entering the window and a rescheduled item both notify');

-- ---- task assigned (FR-4.6) -------------------------------------------------------------
insert into public.group_projects (id, owner_id, title, deadline) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a1', 'Capstone', now() + interval '30 days');
insert into public.project_members (project_id, user_id) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a2')
  on conflict do nothing;
insert into public.tasks (id, project_id, description, due_at, assignee_id, created_by) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Draft report',
   now() + interval '5 days', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'Own task',
   now() + interval '5 days', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000b1', 'Nobody yet',
   now() + interval '5 days', null, '00000000-0000-0000-0000-0000000000a1');
select public._t_assert((select message from public.notifications
  where user_id = '00000000-0000-0000-0000-0000000000a2' and type = 'TASK_ASSIGNED')
  = 'Sam assigned you "Draft report" in Capstone', 'assignee is notified with creator, task and project');
select public._t_assert((select count(*) from public.notifications where type = 'TASK_ASSIGNED') = 1,
  'no notification for self-assigned or unassigned tasks');

-- ---- document ready --------------------------------------------------------------------
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a2',
   (select id from public.courses limit 1), 'lecture4.pdf', '00000000-0000-0000-0000-0000000000a2/x.pdf');
update public.documents set status = 'FAILED' where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select count(*) from public.notifications where type = 'DOCUMENT_READY') = 0,
  'FAILED does not notify');
update public.documents set status = 'READY' where id = '00000000-0000-0000-0000-0000000000f1';
update public.documents set status = 'READY' where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select count(*) from public.notifications
  where type = 'DOCUMENT_READY' and user_id = '00000000-0000-0000-0000-0000000000a2') = 1,
  'READY notifies the owner exactly once');

-- ---- who can read and change what ---------------------------------------------------------
select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert((select count(*) from public.notifications) = 2 and
  (select count(*) from public.notifications where user_id <> '00000000-0000-0000-0000-0000000000a2') = 0,
  'a student sees only their own notifications');
select public._t_assert(public._t_rows($q$update public.notifications set state = 'READ'
  where type = 'DOCUMENT_READY'$q$) = 1, 'a student can mark their own notification read');
select public._t_assert(public._t_fails($q$update public.notifications set message = 'edited'$q$),
  'only state is updatable');
select public._t_assert(public._t_fails($q$update public.notifications set user_id =
  '00000000-0000-0000-0000-0000000000a1'$q$), 'a notification cannot be handed to someone else');
select public._t_assert(public._t_fails($q$insert into public.notifications (user_id, type, message)
  values ('00000000-0000-0000-0000-0000000000a1', 'DEADLINE', 'spam')$q$), 'clients cannot insert notifications');
select public._t_assert(public._t_rows($q$delete from public.notifications$q$) = 0, 'clients cannot delete notifications');
select public._t_assert(public._t_fails($q$select public.create_deadline_notifications()$q$),
  'clients cannot run the deadline scan');

reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_rows($q$update public.notifications set state = 'READ'
  where user_id = '00000000-0000-0000-0000-0000000000a2'$q$) = 0, 'a student cannot change someone else''s notification');
select public._t_assert((select count(*) from public.notifications where type = 'DEADLINE') = 4,
  'the other student sees their own deadline notifications');
reset role;

do $$ begin raise notice 'ALL NOTIFICATION TESTS PASSED'; end $$;

rollback;
