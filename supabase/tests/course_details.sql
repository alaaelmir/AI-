-- Test for migration 0009 (course professor + description). Rolls back.
-- Success: the last notice reads "ALL COURSE DETAIL TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000c1', 'owner@course.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'other@course.test');

select public._t_as('00000000-0000-0000-0000-0000000000c1');

insert into public.courses (id, code, name)
  values ('00000000-0000-0000-0000-00000000c001', 'CS 1', 'No details');
insert into public.courses (id, code, name, professor, description)
  values ('00000000-0000-0000-0000-00000000c002', 'CS 2', 'Details', 'Dr. Ada', 'Graphs and trees');

select public._t_assert(
  (select professor is null and description is null from public.courses
    where id = '00000000-0000-0000-0000-00000000c001'),
  'details are optional');
select public._t_assert(
  (select professor = 'Dr. Ada' and description = 'Graphs and trees' from public.courses
    where id = '00000000-0000-0000-0000-00000000c002'),
  'owner saves professor and description');
select public._t_assert(
  public._t_fails($q$update public.courses set professor = repeat('x', 121)
    where id = '00000000-0000-0000-0000-00000000c002'$q$),
  'professor over 120 chars rejected');
select public._t_assert(
  public._t_fails($q$update public.courses set description = repeat('x', 1001)
    where id = '00000000-0000-0000-0000-00000000c002'$q$),
  'description over 1000 chars rejected');

select public._t_as('00000000-0000-0000-0000-0000000000c2');
select public._t_assert(
  (select count(*) = 0 from public.courses), 'other user sees no course details');
update public.courses set professor = 'hacked' where id = '00000000-0000-0000-0000-00000000c002';

select public._t_as('00000000-0000-0000-0000-0000000000c1');
select public._t_assert(
  (select professor = 'Dr. Ada' from public.courses where id = '00000000-0000-0000-0000-00000000c002'),
  'other user cannot change professor');

do $$ begin raise notice 'ALL COURSE DETAIL TESTS PASSED'; end $$;

rollback;
