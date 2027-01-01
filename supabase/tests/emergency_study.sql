-- Test for migration 0031 (emergency study). Rolls back.
-- Success: the last notice reads "ALL EMERGENCY STUDY TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000b1', 'a@emergency.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@emergency.test');

select public._t_assert((select emergency_study from public.profiles where id = '00000000-0000-0000-0000-0000000000b1') = false, 'emergency mode starts off');

select public._t_as('00000000-0000-0000-0000-0000000000b1');
update public.profiles set emergency_study = true where id = '00000000-0000-0000-0000-0000000000b1';
select public._t_assert((select emergency_study from public.profiles where id = auth.uid()) = true, 'owner turns emergency mode on');
select public._t_assert(public._t_fails($q$update public.profiles set name = 'Nope' where id = auth.uid()$q$), 'owner cannot change other profile columns');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b1');
update public.profiles set emergency_study = false where id = auth.uid();
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b2');
update public.profiles set emergency_study = true where id = '00000000-0000-0000-0000-0000000000b1';
reset role;
select public._t_assert((select emergency_study from public.profiles where id = '00000000-0000-0000-0000-0000000000b1') = false, 'another user cannot change the flag');

do $$ begin raise notice 'ALL EMERGENCY STUDY TESTS PASSED'; end $$;

rollback;
