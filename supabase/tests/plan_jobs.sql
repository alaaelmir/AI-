-- Test for migration 0010 (plan_jobs + claim_plan_run). Rolls back.
-- Success: the last notice reads "ALL PLAN RATE LIMIT TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000d1', 'a@plan.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'b@plan.test');

-- 20 calls pass, the 21st is refused and leaves no row behind.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000d1';
  i integer;
begin
  for i in 1..20 loop
    perform public.claim_plan_run(a, 20);
  end loop;
  perform public._t_assert((select count(*) from public.plan_jobs where user_id = a) = 20, '20 runs recorded');
  perform public._t_assert(public._t_fails(format('select public.claim_plan_run(%L, 20)', a)), '21st run is RateLimited');
  perform public._t_assert((select count(*) from public.plan_jobs where user_id = a) = 20, 'refused run is not recorded');
end $$;

-- The error is the RateLimited code the Edge Function maps to 429.
do $$
declare
  a uuid := '00000000-0000-0000-0000-0000000000d1';
  msg text;
begin
  begin
    perform public.claim_plan_run(a, 20);
  exception when others then
    msg := sqlerrm;
  end;
  perform public._t_assert(msg = 'RateLimited', 'error message is RateLimited');
end $$;

-- One student's runs do not use up another's.
select public._t_assert(not public._t_fails(
  $q$select public.claim_plan_run('00000000-0000-0000-0000-0000000000d2', 20)$q$), 'other user is not limited');

-- Rolling window: runs older than 24 h stop counting.
delete from public.plan_jobs where user_id = '00000000-0000-0000-0000-0000000000d1';
insert into public.plan_jobs (user_id, created_at)
  select '00000000-0000-0000-0000-0000000000d1', now() - interval '25 hours' from generate_series(1, 20);
select public._t_assert(not public._t_fails(
  $q$select public.claim_plan_run('00000000-0000-0000-0000-0000000000d1', 20)$q$), 'runs older than 24 h do not count');
delete from public.plan_jobs where user_id = '00000000-0000-0000-0000-0000000000d1';
insert into public.plan_jobs (user_id, created_at)
  select '00000000-0000-0000-0000-0000000000d1', now() - interval '23 hours' from generate_series(1, 20);
select public._t_assert(public._t_fails(
  $q$select public.claim_plan_run('00000000-0000-0000-0000-0000000000d1', 20)$q$), 'runs inside 24 h count');

-- Clients cannot read, write or call anything.
select public._t_as('00000000-0000-0000-0000-0000000000d1');
select public._t_assert(public._t_fails('select * from public.plan_jobs'), 'client cannot read plan_jobs');
select public._t_assert(public._t_fails($q$insert into public.plan_jobs (user_id) values ('00000000-0000-0000-0000-0000000000d1')$q$), 'client cannot insert plan_jobs');
select public._t_assert(public._t_fails($q$delete from public.plan_jobs$q$), 'client cannot delete plan_jobs');
select public._t_assert(public._t_fails($q$select public.claim_plan_run('00000000-0000-0000-0000-0000000000d1', 20)$q$), 'client cannot call claim_plan_run');
reset role;

-- Deleting the user removes their runs.
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d2';
select public._t_assert((select count(*) from public.plan_jobs where user_id = '00000000-0000-0000-0000-0000000000d2') = 0, 'runs deleted with the user');

do $$ begin raise notice 'ALL PLAN RATE LIMIT TESTS PASSED'; end $$;

rollback;
