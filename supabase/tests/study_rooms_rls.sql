-- Test for migration 0026 (study rooms). Rolls back.
-- Success: the last notice reads "ALL STUDY ROOM TESTS PASSED".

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

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'owner@room.test', '{}'),
  ('00000000-0000-0000-0000-0000000000d2', 'mate@room.test', '{}'),
  ('00000000-0000-0000-0000-0000000000d3', 'out@room.test', '{}');
create temp table ids (room uuid);
grant all on ids to authenticated;

select public._t_as('00000000-0000-0000-0000-0000000000d1');
with r as (insert into public.study_rooms (name) values ('Exam night') returning id) insert into ids select id from r;
select public._t_assert((select count(*) from public.study_room_members) = 1, 'the creator is a member');
select public.add_room_member((select room from ids), ' MATE@room.test ');
select public._t_assert((select count(*) from public.study_room_members) = 2, 'owner invites by email');
select public._t_assert((select count(*) from public.profiles) = 2, 'members see each other, not outsiders');
select public._t_assert(public._t_fails($q$update public.study_rooms set started_at = now() - interval '1 day'$q$), 'timer cannot be written directly');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d2');
select public._t_assert(public._t_fails(format($q$select public.add_room_member(%L, 'out@room.test')$q$, (select room from ids))), 'a member cannot invite');
select public.control_room_timer((select room from ids), 'start', 50, 10, 2);
select public._t_assert((select started_at is not null and focus_min = 50 and rounds = 2 from public.study_rooms), 'a member starts the timer');
select public.control_room_timer((select room from ids), 'pause');
select public._t_assert((select paused_at is not null from public.study_rooms), 'pause');
select public.control_room_timer((select room from ids), 'resume');
select public._t_assert((select paused_at is null and paused_ms >= 0 from public.study_rooms), 'resume');
select public.control_room_timer((select room from ids), 'stop');
select public._t_assert((select started_at is null from public.study_rooms), 'stop');
select public._t_assert(public._t_fails(format($q$select public.control_room_timer(%L, 'start', 0)$q$, (select room from ids))), 'a bad length is rejected');
select public._t_assert(public._t_fails(format($q$select public.control_room_timer(%L, 'jump')$q$, (select room from ids))), 'an unknown action is rejected');
insert into public.study_room_goals (room_id, text) values ((select room from ids), 'Chapter 3');
update public.study_room_goals set done = true;
select public._t_assert((select bool_and(done) from public.study_room_goals), 'members add and tick goals');
select public._t_assert(public._t_fails($q$update public.study_room_goals set text = 'x'$q$), 'goal text is not editable');
delete from public.study_rooms;
select public._t_assert((select count(*) from public.study_rooms) = 1, 'a member cannot delete the room');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d3');
select public._t_assert((select count(*) from public.study_rooms) + (select count(*) from public.study_room_goals) + (select count(*) from public.study_room_members) = 0, 'an outsider sees nothing');
select public._t_assert(public._t_fails(format($q$select public.control_room_timer(%L, 'start')$q$, (select room from ids))), 'an outsider cannot control the timer');
select public._t_assert(public._t_fails(format($q$insert into public.study_room_goals (room_id, text) values (%L, 'x')$q$, (select room from ids))), 'an outsider cannot add a goal');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d1');
delete from public.study_room_members where user_id = auth.uid();
select public._t_assert((select count(*) from public.study_room_members) = 2, 'the owner cannot leave');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000d2');
delete from public.study_room_members where user_id = auth.uid();
select public._t_assert((select count(*) from public.study_rooms) = 0, 'after leaving, the room is hidden');
reset role;

do $$ begin raise notice 'ALL STUDY ROOM TESTS PASSED'; end $$;

rollback;
