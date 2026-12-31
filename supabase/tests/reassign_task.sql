-- Test for migration 0022 (reassign_task). Run it whole in the Supabase SQL editor.
-- It creates fake users, impersonates each one, and asserts what they can and cannot do.
-- Everything runs in one transaction and ends with ROLLBACK, so nothing is left behind.
-- Success: the last notice reads "ALL REASSIGN TESTS PASSED". Failure: an exception naming the case.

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner@re.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'member@re.test'),
  ('00000000-0000-0000-0000-0000000000d3', 'outsider@re.test');
insert into public.group_projects (id, owner_id, title, deadline) values
  ('00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-0000000000d1', 'Report', now() + interval '10 days');
insert into public.project_members (project_id, user_id) values
  ('00000000-0000-0000-0000-00000000a0d1', '00000000-0000-0000-0000-0000000000d2');
insert into public.tasks (id, project_id, description, due_at, created_by) values
  ('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-00000000a0d1', 'Write intro', now() + interval '2 days', '00000000-0000-0000-0000-0000000000d1');

select public._t_as('00000000-0000-0000-0000-0000000000d1');
select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-0000000000d2');
select public._t_assert((select assignee_id from public.tasks) = '00000000-0000-0000-0000-0000000000d2', 'owner reassigns');
select public._t_assert(public._t_fails($q$select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-0000000000d3')$q$), 'assignee must be a member');
reset role;
select public._t_assert((select count(*) from public.notifications where user_id = '00000000-0000-0000-0000-0000000000d2' and type = 'TASK_ASSIGNED') = 1, 'new assignee is told once');

select public._t_as('00000000-0000-0000-0000-0000000000d2');
select public._t_assert(public._t_fails($q$select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', null)$q$), 'assignee cannot reassign');
select public._t_assert(public._t_fails($q$update public.tasks set assignee_id = null$q$), 'no direct update of the assignee');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d3');
select public._t_assert(public._t_fails($q$select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-0000000000d3')$q$), 'outsider cannot reassign');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d1');
select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', null);
select public._t_assert((select assignee_id from public.tasks) is null, 'owner can unassign');
update public.tasks set status = 'DONE';
select public._t_assert(public._t_fails($q$select public.reassign_task('00000000-0000-0000-0000-00000000b0d1', '00000000-0000-0000-0000-0000000000d2')$q$), 'a done task keeps its assignee');
reset role;

do $$ begin raise notice 'ALL REASSIGN TESTS PASSED'; end $$;

rollback;
