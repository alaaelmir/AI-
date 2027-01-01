-- Test for migration 0032 (assignment subtasks). Rolls back.
-- Success: the last notice reads "ALL ASSIGNMENT SUBTASK TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000c1', 'a@steps.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'b@steps.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-0000000000c1', 'Algorithms', 'CS1');
insert into public.items (id, user_id, course_id, type, title, due_at) values
  ('00000000-0000-0000-0000-00000000a0c1', '00000000-0000-0000-0000-0000000000c1',
   '00000000-0000-0000-0000-00000000c0c1', 'assignment', 'Essay', '2027-02-01T12:00:00Z'),
  ('00000000-0000-0000-0000-00000000e0c1', '00000000-0000-0000-0000-0000000000c1',
   '00000000-0000-0000-0000-00000000c0c1', 'exam', 'Midterm', '2027-02-10T12:00:00Z');

select public._t_as('00000000-0000-0000-0000-0000000000c1');
insert into public.assignment_subtasks (item_id, title, due_at, position)
  values ('00000000-0000-0000-0000-00000000a0c1', 'Outline', '2027-01-20T12:00:00Z', 1);
select public._t_assert((select count(*) from public.assignment_subtasks) = 1, 'owner saves a step');
select public._t_assert(public._t_fails($q$insert into public.assignment_subtasks (item_id, title, due_at, position) values ('00000000-0000-0000-0000-00000000a0c1', 'Late', '2027-02-02T12:00:00Z', 2)$q$), 'a step cannot be due after the assignment');
select public._t_assert(public._t_fails($q$insert into public.assignment_subtasks (item_id, title, due_at, position) values ('00000000-0000-0000-0000-00000000e0c1', 'Revise', '2027-02-01T12:00:00Z', 1)$q$), 'an exam cannot have assignment steps');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000c2');
select public._t_assert((select count(*) from public.assignment_subtasks) = 0, 'other user reads no steps');
select public._t_assert(public._t_fails($q$insert into public.assignment_subtasks (item_id, title, due_at, position) values ('00000000-0000-0000-0000-00000000a0c1', 'Stolen', '2027-01-21T12:00:00Z', 2)$q$), 'other user cannot add a step');
reset role;

do $$ begin raise notice 'ALL ASSIGNMENT SUBTASK TESTS PASSED'; end $$;

rollback;
