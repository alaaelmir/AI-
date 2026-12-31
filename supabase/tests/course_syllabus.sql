-- Test for migration 0017 (course syllabus). Rolls back.
-- Success: the last notice reads "ALL COURSE SYLLABUS TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000e1', 'owner@sem.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'other@sem.test');

select public._t_as('00000000-0000-0000-0000-0000000000e1');

insert into public.courses (id, code, name)
  values ('00000000-0000-0000-0000-00000000e001', 'CS 1', 'No syllabus');
insert into public.courses (id, code, name, syllabus)
  values ('00000000-0000-0000-0000-00000000e002', 'CS 2', 'With syllabus', E'Week 1: sorting\nWeek 2: graphs');

select public._t_assert(
  (select syllabus is null from public.courses where id = '00000000-0000-0000-0000-00000000e001'),
  'syllabus is optional');
select public._t_assert(
  (select syllabus = E'Week 1: sorting\nWeek 2: graphs' from public.courses where id = '00000000-0000-0000-0000-00000000e002'),
  'owner saves a syllabus with line breaks');
select public._t_assert(
  not public._t_fails($q$update public.courses set syllabus = repeat('x', 4000)
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'syllabus of exactly 4000 chars accepted');
select public._t_assert(
  public._t_fails($q$update public.courses set syllabus = repeat('x', 4001)
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'syllabus over 4000 chars rejected');
select public._t_assert(
  public._t_fails($q$update public.courses set syllabus = ''
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'empty syllabus rejected');
select public._t_assert(
  public._t_fails($q$update public.courses set syllabus = '   '
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'blank syllabus rejected');
select public._t_assert(
  not public._t_fails($q$update public.courses set syllabus = null
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'syllabus can be cleared');

select public._t_as('00000000-0000-0000-0000-0000000000e2');
select public._t_assert((select count(*) = 0 from public.courses), 'other user sees no courses');
update public.courses set syllabus = 'hacked' where id = '00000000-0000-0000-0000-00000000e001';

select public._t_as('00000000-0000-0000-0000-0000000000e1');
select public._t_assert(
  (select syllabus is null from public.courses where id = '00000000-0000-0000-0000-00000000e001'),
  'other user cannot change the syllabus');

do $$ begin raise notice 'ALL COURSE SYLLABUS TESTS PASSED'; end $$;

rollback;
