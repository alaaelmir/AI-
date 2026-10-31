-- RLS test for migration 0005 (group projects). Run it whole in the Supabase SQL editor.
-- It creates three fake users, impersonates each one, and asserts what they can and cannot do.
-- Everything runs in one transaction and ends with ROLLBACK, so nothing is left behind.
-- Success: the last notice reads "ALL PROJECT RLS TESTS PASSED". Failure: an exception naming the case.

begin;

-- Helpers live in public for this transaction only (rolled back with everything else).
create function public._t_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;

-- Runs sql as the current user and returns how many rows it touched.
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

-- Fixed ids so the statements below stay readable.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner@rls.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'member@rls.test'),
  ('00000000-0000-0000-0000-0000000000a3', 'outsider@rls.test');

select public._t_assert((select count(*) from public.profiles where email like '%@rls.test') = 3,
  'profiles are created for new users');

-- ---- owner creates a project ------------------------------------------------------------
select public._t_as('00000000-0000-0000-0000-0000000000a1');
insert into public.group_projects (id, title, deadline)
  values ('00000000-0000-0000-0000-0000000000b1', 'Capstone', now() + interval '30 days');
select public._t_assert((select count(*) from public.project_members
  where project_id = '00000000-0000-0000-0000-0000000000b1') = 1, 'owner is the first member');
select public._t_assert(public._t_fails($q$
  insert into public.tasks (project_id, description, due_at)
  values ('00000000-0000-0000-0000-0000000000b1', 'too early', now() + interval '1 day')$q$),
  'tasks are blocked with only one member');
select public._t_assert(public._t_fails($q$
  insert into public.project_members (project_id, user_id)
  values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000a3')$q$),
  'clients cannot insert members directly');
select public._t_assert(public._t_fails($q$select public.add_project_member(
  '00000000-0000-0000-0000-0000000000b1', 'nobody@rls.test')$q$), 'adding an unregistered email fails');
select public.add_project_member('00000000-0000-0000-0000-0000000000b1', ' MEMBER@rls.test ');
select public._t_assert((select count(*) from public.project_members
  where project_id = '00000000-0000-0000-0000-0000000000b1') = 2, 'owner adds a member by email (case-insensitive)');

-- ---- outsider sees nothing ----------------------------------------------------------------
reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a3');
select public._t_assert((select count(*) from public.group_projects) = 0, 'outsider cannot see the project');
select public._t_assert((select count(*) from public.project_members) = 0, 'outsider cannot see members');
select public._t_assert((select count(*) from public.profiles where email = 'owner@rls.test') = 0,
  'outsider cannot read the owner profile');
select public._t_assert(public._t_fails($q$select public.add_project_member(
  '00000000-0000-0000-0000-0000000000b1', 'outsider@rls.test')$q$), 'non-owner cannot add members');

-- ---- member creates tasks -------------------------------------------------------------------
reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert((select count(*) from public.group_projects) = 1, 'member sees the project');
select public._t_assert((select count(*) from public.profiles where email = 'owner@rls.test') = 1,
  'member can read the owner profile');
insert into public.tasks (id, project_id, description, due_at, assignee_id) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', 'Draft report',
   now() + interval '5 days', '00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_fails($q$
  insert into public.tasks (project_id, description, due_at, assignee_id)
  values ('00000000-0000-0000-0000-0000000000b1', 'bad assignee', now() + interval '5 days',
          '00000000-0000-0000-0000-0000000000a3')$q$), 'assignee must be a member');
select public._t_assert(public._t_fails($q$
  insert into public.tasks (project_id, description, due_at, status)
  values ('00000000-0000-0000-0000-0000000000b1', 'sneaky', now() + interval '5 days', 'DONE')$q$),
  'new tasks must start as TODO');
select public._t_assert(public._t_rows($q$update public.tasks set status = 'DONE'
  where id = '00000000-0000-0000-0000-0000000000c1'$q$) = 0,
  'creator who is neither assignee nor owner cannot change status');
insert into public.tasks (id, project_id, description, due_at, assignee_id) values
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'My part',
   now() + interval '6 days', '00000000-0000-0000-0000-0000000000a2');
select public._t_assert(public._t_rows($q$update public.tasks set status = 'IN_PROGRESS'
  where id = '00000000-0000-0000-0000-0000000000c2'$q$) = 1, 'assignee can change status');
select public._t_assert(public._t_fails($q$update public.tasks set description = 'edited'
  where id = '00000000-0000-0000-0000-0000000000c2'$q$), 'only status is updatable');
select public._t_assert(public._t_rows($q$delete from public.tasks
  where id = '00000000-0000-0000-0000-0000000000c1'$q$) = 0, 'member cannot delete tasks');
select public._t_assert(public._t_rows($q$delete from public.group_projects
  where id = '00000000-0000-0000-0000-0000000000b1'$q$) = 0, 'member cannot delete the project');

-- ---- outsider cannot touch tasks ----------------------------------------------------------
reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a3');
select public._t_assert((select count(*) from public.tasks) = 0, 'outsider cannot see tasks');
select public._t_assert(public._t_rows($q$update public.tasks set status = 'DONE'$q$) = 0,
  'outsider cannot update tasks');

-- ---- owner manages ------------------------------------------------------------------------
reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_rows($q$update public.tasks set status = 'DONE'
  where id = '00000000-0000-0000-0000-0000000000c2'$q$) = 1, 'owner can change any task status');
select public._t_assert(public._t_rows($q$delete from public.project_members
  where user_id = '00000000-0000-0000-0000-0000000000a1'$q$) = 0, 'owner cannot remove themselves');
select public._t_assert(public._t_rows($q$delete from public.project_members
  where user_id = '00000000-0000-0000-0000-0000000000a2'$q$) = 1, 'owner can remove a member');
reset role;
select public._t_assert((select assignee_id is null from public.tasks
  where id = '00000000-0000-0000-0000-0000000000c2'), 'removed member''s tasks become unassigned');

select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(public._t_rows($q$delete from public.tasks
  where id = '00000000-0000-0000-0000-0000000000c1'$q$) = 1, 'owner can delete a task');
select public._t_assert(public._t_rows($q$delete from public.group_projects
  where id = '00000000-0000-0000-0000-0000000000b1'$q$) = 1, 'owner can delete the project');
reset role;
select public._t_assert((select count(*) from public.tasks) = 0 and
  (select count(*) from public.project_members) = 0, 'deleting the project cascades');

do $$ begin raise notice 'ALL PROJECT RLS TESTS PASSED'; end $$;

rollback;
