-- #123: study rooms with a shared focus timer and goals (ADR 0019). Access is by membership,
-- as for group projects (0005). The timer is written only by control_room_timer(), with the
-- database clock, so every member computes the same time.

create table public.study_rooms (
  id         uuid primary key default gen_random_uuid(),
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name       text not null check (length(trim(name)) > 0 and length(name) <= 100),
  focus_min  integer not null default 25 check (focus_min between 1 and 180),
  break_min  integer not null default 5 check (break_min between 0 and 60),
  rounds     integer not null default 4 check (rounds between 1 and 12),
  -- Null while no timer is running.
  started_at timestamptz,
  paused_at  timestamptz,
  paused_ms  bigint not null default 0,
  created_at timestamptz not null default now()
);

create table public.study_room_members (
  room_id  uuid not null references public.study_rooms(id) on delete cascade,
  user_id  uuid not null references auth.users(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create index study_room_members_user_idx on public.study_room_members (user_id);

create table public.study_room_goals (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.study_rooms(id) on delete cascade,
  text       text not null check (length(trim(text)) > 0 and length(text) <= 200),
  done       boolean not null default false,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index study_room_goals_room_idx on public.study_room_goals (room_id);

create function public.is_room_member(r uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.study_room_members where room_id = r and user_id = auth.uid());
$$;

create function public.is_room_owner(r uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.study_rooms where id = r and owner_id = auth.uid());
$$;

create function public.add_owner_to_room() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.study_room_members (room_id, user_id) values (new.id, new.owner_id);
  return new;
end $$;

create trigger room_owner_member after insert on public.study_rooms
  for each row execute function public.add_owner_to_room();

create function public.add_room_member(p_room uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not public.is_room_owner(p_room) then
    raise exception 'NotOwner' using errcode = '42501';
  end if;
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'UserNotFound' using errcode = 'P0002';
  end if;
  insert into public.study_room_members (room_id, user_id) values (p_room, v_user) on conflict do nothing;
end $$;

-- Any member starts, pauses, resumes or stops. The lengths are only read by 'start'.
create function public.control_room_timer(
  p_room uuid, p_action text, p_focus integer default 25, p_break integer default 5, p_rounds integer default 4
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_room_member(p_room) then
    raise exception 'NotMember' using errcode = '42501';
  end if;
  if p_action = 'start' then
    update public.study_rooms set focus_min = p_focus, break_min = p_break, rounds = p_rounds,
      started_at = now(), paused_at = null, paused_ms = 0 where id = p_room;
  elsif p_action = 'pause' then
    update public.study_rooms set paused_at = now()
      where id = p_room and started_at is not null and paused_at is null;
  elsif p_action = 'resume' then
    update public.study_rooms
      set paused_ms = paused_ms + (extract(epoch from (now() - paused_at)) * 1000)::bigint, paused_at = null
      where id = p_room and paused_at is not null;
  elsif p_action = 'stop' then
    update public.study_rooms set started_at = null, paused_at = null, paused_ms = 0 where id = p_room;
  else
    raise exception 'BadAction' using errcode = '22023';
  end if;
end $$;

-- Lets a device measure how far its clock is from the database's.
create function public.server_time() returns timestamptz
language sql stable as $$ select clock_timestamp() $$;

revoke all on function public.is_room_member(uuid), public.is_room_owner(uuid), public.add_room_member(uuid, text),
  public.control_room_timer(uuid, text, integer, integer, integer), public.server_time() from public, anon;
grant execute on function public.is_room_member(uuid), public.is_room_owner(uuid), public.add_room_member(uuid, text),
  public.control_room_timer(uuid, text, integer, integer, integer), public.server_time() to authenticated;

alter table public.study_rooms enable row level security;
alter table public.study_room_members enable row level security;
alter table public.study_room_goals enable row level security;

create policy rooms_select on public.study_rooms for select to authenticated
  using (owner_id = auth.uid() or public.is_room_member(id));
create policy rooms_insert on public.study_rooms for insert to authenticated with check (owner_id = auth.uid());
create policy rooms_delete on public.study_rooms for delete to authenticated using (owner_id = auth.uid());

create policy room_members_select on public.study_room_members for select to authenticated
  using (public.is_room_member(room_id));
-- The owner removes others; a member may leave. The owner deletes the room instead of leaving it.
create policy room_members_delete on public.study_room_members for delete to authenticated
  using (
    (public.is_room_owner(room_id) and user_id <> auth.uid())
    or (user_id = auth.uid() and not public.is_room_owner(room_id))
  );

create policy room_goals_select on public.study_room_goals for select to authenticated
  using (public.is_room_member(room_id));
create policy room_goals_insert on public.study_room_goals for insert to authenticated
  with check (public.is_room_member(room_id) and created_by = auth.uid());
create policy room_goals_update on public.study_room_goals for update to authenticated
  using (public.is_room_member(room_id)) with check (public.is_room_member(room_id));
create policy room_goals_delete on public.study_room_goals for delete to authenticated
  using ((created_by = auth.uid() and public.is_room_member(room_id)) or public.is_room_owner(room_id));

revoke all on table public.study_rooms, public.study_room_members, public.study_room_goals from anon, authenticated;
grant select, delete on public.study_rooms, public.study_room_members, public.study_room_goals to authenticated;
grant insert (name) on public.study_rooms to authenticated;
grant insert (room_id, text) on public.study_room_goals to authenticated;
grant update (done) on public.study_room_goals to authenticated;

-- People in a room see each other's name and email, as in a project.
create policy profiles_select_rooms on public.profiles for select to authenticated
  using (
    exists (
      select 1 from public.study_room_members m
      where m.user_id = profiles.id and public.is_room_member(m.room_id)
    )
  );

-- Supabase Realtime tells open screens to reload. It applies the same policies. Skipped where the
-- publication does not exist (the PGlite tests).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.study_rooms, public.study_room_members, public.study_room_goals;
  end if;
end $$;
