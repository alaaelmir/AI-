-- Test for migration 0011 (course semester). Rolls back.
-- Success: the last notice reads "ALL COURSE SEMESTER TESTS PASSED".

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
  values ('00000000-0000-0000-0000-00000000e001', 'CS 1', 'No semester');
insert into public.courses (id, code, name, semester)
  values ('00000000-0000-0000-0000-00000000e002', 'CS 2', 'With semester', 'Fall 2026');

select public._t_assert(
  (select semester is null from public.courses where id = '00000000-0000-0000-0000-00000000e001'),
  'semester is optional');
select public._t_assert(
  (select semester = 'Fall 2026' from public.courses where id = '00000000-0000-0000-0000-00000000e002'),
  'owner saves semester');
select public._t_assert(
  not public._t_fails($q$update public.courses set semester = repeat('x', 40)
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'semester of exactly 40 chars accepted');
select public._t_assert(
  public._t_fails($q$update public.courses set semester = repeat('x', 41)
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'semester over 40 chars rejected');
select public._t_assert(
  public._t_fails($q$update public.courses set semester = ''
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'empty semester rejected');
select public._t_assert(
  public._t_fails($q$update public.courses set semester = '   '
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'blank semester rejected');
select public._t_assert(
  not public._t_fails($q$update public.courses set semester = null
    where id = '00000000-0000-0000-0000-00000000e002'$q$),
  'semester can be cleared');

select public._t_as('00000000-0000-0000-0000-0000000000e2');
select public._t_assert((select count(*) = 0 from public.courses), 'other user sees no courses');
update public.courses set semester = 'hacked' where id = '00000000-0000-0000-0000-00000000e001';

select public._t_as('00000000-0000-0000-0000-0000000000e1');
select public._t_assert(
  (select semester is null from public.courses where id = '00000000-0000-0000-0000-00000000e001'),
  'other user cannot change semester');

do $$ begin raise notice 'ALL COURSE SEMESTER TESTS PASSED'; end $$;

rollback;
