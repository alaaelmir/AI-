-- Test for migration 0037 (focus time counted on an assignment). Rolls back.
-- Success: the last notice reads "ALL FOCUS HOURS TESTS PASSED".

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

-- Saves a session for an item, as the app does.
create function public._t_focus(start text, minutes int, item text) returns void language plpgsql as $$
begin
  insert into public.focus_logs (started_at, focus_minutes, completed, item_id)
  values (start::timestamptz, minutes, true, item::uuid);
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'a@hours.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'b@hours.test');
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000f1', 'CS1', 'One');
insert into public.items (id, user_id, course_id, type, title, due_at, hours_logged) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', 'assignment', 'Lab', now() + interval '5 days', 2),
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c1', 'exam', 'Midterm', now() + interval '5 days', 0);

select public._t_as('00000000-0000-0000-0000-0000000000f1');

select public._t_focus('2026-12-01T08:00:00Z', 25, '00000000-0000-0000-0000-0000000000a1');
select public._t_assert((select hours_logged from public.items where id = '00000000-0000-0000-0000-0000000000a1') = 2.4, '25 minutes add to the hours already logged');
select public._t_focus('2026-12-01T09:00:00Z', 25, '00000000-0000-0000-0000-0000000000a1');
select public._t_focus('2026-12-01T10:00:00Z', 25, '00000000-0000-0000-0000-0000000000a1');
-- 75 minutes are 1.3 h (1.25 rounded). Rounding each session on its own would give 1.2.
select public._t_assert((select hours_logged from public.items where id = '00000000-0000-0000-0000-0000000000a1') = 3.3, 'short sessions do not lose time to rounding');

select public._t_assert(public._t_fails($q$select public._t_focus('2026-12-01T10:00:00Z', 25, '00000000-0000-0000-0000-0000000000a1')$q$), 'the same timer is refused');
select public._t_assert((select hours_logged from public.items where id = '00000000-0000-0000-0000-0000000000a1') = 3.3, 'and adds no hours');

select public._t_assert(public._t_fails($q$select public._t_focus('2026-12-01T11:00:00Z', 30, '00000000-0000-0000-0000-0000000000e1')$q$), 'an exam takes no hours');
insert into public.focus_logs (started_at, focus_minutes, completed) values ('2026-12-01T12:00:00Z', 30, true);
select public._t_assert((select sum(hours_logged) from public.items) = 3.3, 'a session for nothing changes no item');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public._t_assert(public._t_fails($q$select public._t_focus('2026-12-01T13:00:00Z', 60, '00000000-0000-0000-0000-0000000000a1')$q$), 'cannot add hours to another student''s assignment');
reset role;
select public._t_assert((select hours_logged from public.items where id = '00000000-0000-0000-0000-0000000000a1') = 3.3, 'their assignment is unchanged');

delete from public.items where id = '00000000-0000-0000-0000-0000000000a1';
select public._t_assert((select count(*) from public.focus_logs where item_id is null) = 4, 'deleting an assignment keeps the focus history');

do $$ begin raise notice 'ALL FOCUS HOURS TESTS PASSED'; end $$;

rollback;
