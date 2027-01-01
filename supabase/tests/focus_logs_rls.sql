-- Test for migration 0025 (focus_logs). Rolls back.
-- Success: the last notice reads "ALL FOCUS LOG TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000f1', 'a@focus.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'b@focus.test');

select public._t_as('00000000-0000-0000-0000-0000000000f1');
insert into public.focus_logs (started_at, focus_minutes, completed, objective) values ('2026-12-01T08:00:00Z', 25, true, 'Limits');
select public._t_assert((select count(*) from public.focus_logs) = 1, 'owner saves and reads a session');
select public._t_assert(public._t_fails($q$insert into public.focus_logs (started_at, focus_minutes, completed) values ('2026-12-01T08:00:00Z', 25, true)$q$), 'the same timer is not saved twice');
select public._t_assert(public._t_fails($q$insert into public.focus_logs (user_id, started_at, focus_minutes, completed) values ('00000000-0000-0000-0000-0000000000f2', '2026-12-01T09:00:00Z', 25, true)$q$), 'cannot write for someone else');
select public._t_assert(public._t_fails($q$update public.focus_logs set focus_minutes = 600$q$), 'sessions are not edited');
select public._t_assert(public._t_fails($q$insert into public.focus_logs (started_at, focus_minutes, completed) values ('2026-12-01T10:00:00Z', 0, true)$q$), 'an empty session is rejected');
select public._t_assert(public._t_fails($q$insert into public.focus_logs (started_at, focus_minutes, completed) values (now() + interval '3 days', 25, true)$q$), 'a future session is rejected');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public._t_assert((select count(*) from public.focus_logs) = 0, 'another student sees nothing');
delete from public.focus_logs;
reset role;
select public._t_assert((select count(*) from public.focus_logs) = 1, 'another student deletes nothing');

delete from auth.users where id = '00000000-0000-0000-0000-0000000000f1';
select public._t_assert((select count(*) from public.focus_logs) = 0, 'rows go with the account');

do $$ begin raise notice 'ALL FOCUS LOG TESTS PASSED'; end $$;

rollback;
