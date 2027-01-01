-- Test for migration 0021 (busy times). Rolls back.
-- Success: the last notice reads "ALL BUSY TIME TESTS PASSED".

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

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'one@busy.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'two@busy.test');

select public._t_as('00000000-0000-0000-0000-0000000000a1');
insert into public.busy_times (label, weekday, start_minute, end_minute) values ('Math', 0, 600, 720);
select public._t_assert((select count(*) = 1 from public.busy_times), 'a student adds and reads a busy time');
select public._t_assert(public._t_fails($q$insert into public.busy_times (label, weekday, start_minute, end_minute)
  values ('x', 7, 600, 720)$q$), 'the weekday is 0 to 6');
select public._t_assert(public._t_fails($q$insert into public.busy_times (label, weekday, start_minute, end_minute)
  values ('x', 0, 720, 720)$q$), 'a block must end after it starts');
select public._t_assert(public._t_fails($q$insert into public.busy_times (label, weekday, start_minute, end_minute)
  values ('  ', 0, 600, 720)$q$), 'a block needs a name');
select public._t_assert(public._t_fails($q$insert into public.busy_times (user_id, label, weekday, start_minute, end_minute)
  values ('00000000-0000-0000-0000-0000000000a2', 'x', 0, 600, 720)$q$), 'a student cannot write for another');

reset role;
select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert((select count(*) = 0 from public.busy_times), 'busy times are private');
delete from public.busy_times;
reset role;
select public._t_assert((select count(*) = 1 from public.busy_times), 'another student cannot delete them');

select public._t_as('00000000-0000-0000-0000-0000000000a1');
delete from public.busy_times;
select public._t_assert((select count(*) = 0 from public.busy_times), 'the owner deletes a block');

do $$ begin raise notice 'ALL BUSY TIME TESTS PASSED'; end $$;

rollback;
