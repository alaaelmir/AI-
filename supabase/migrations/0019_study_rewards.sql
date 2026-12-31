-- #116: XP for finished study work. Points are written only by the triggers below, and the primary
-- key lets each event count once. Work finished before this migration earns nothing.

create table public.reward_settings (
  user_id     uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  enabled     boolean not null default true,
  weekly_goal integer not null default 100 check (weekly_goal between 10 and 1000)
);

-- source_id has no foreign key on purpose: deleting the work must not let it be earned again.
create table public.xp_events (
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('session', 'item', 'task', 'quiz')),
  source_id  uuid not null,
  points     integer not null check (points > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, kind, source_id)
);

alter table public.reward_settings enable row level security;
alter table public.xp_events enable row level security;
revoke all on table public.reward_settings, public.xp_events from anon, authenticated;
grant select, insert, update on table public.reward_settings to authenticated;
grant select on table public.xp_events to authenticated;

create policy reward_settings_owner on public.reward_settings
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy xp_events_select on public.xp_events
  for select to authenticated using (user_id = auth.uid());

-- Nothing is recorded while the student has rewards switched off.
create function public.award_xp(p_user uuid, p_kind text, p_source uuid, p_points integer) returns void
language sql security definer set search_path = public as $$
  insert into public.xp_events (user_id, kind, source_id, points)
  select p_user, p_kind, p_source, p_points
  where p_user is not null
    and not exists (select 1 from public.reward_settings where user_id = p_user and not enabled)
  on conflict do nothing;
$$;
revoke all on function public.award_xp(uuid, text, uuid, integer) from public, anon, authenticated;

create function public.award_session_xp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_xp(new.user_id, 'session', new.id, 10);
  return null;
end $$;

create function public.award_item_xp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_xp(new.user_id, 'item', new.id, 20);
  return null;
end $$;

-- The assignee earns the points, even when the project owner marks the task done.
create function public.award_task_xp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_xp(new.assignee_id, 'task', new.id, 15);
  return null;
end $$;

-- One award per lecture, whatever the score.
create function public.award_quiz_xp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.award_xp(new.user_id, 'quiz', new.document_id, 10);
  return null;
end $$;

-- Updates only: a row created already finished earns nothing.
create trigger sessions_xp after update on public.study_sessions
  for each row when (new.done and not old.done) execute function public.award_session_xp();
create trigger items_xp after update on public.items
  for each row when (new.done and not old.done) execute function public.award_item_xp();
create trigger tasks_xp after update on public.tasks
  for each row when (new.status = 'DONE' and old.status <> 'DONE') execute function public.award_task_xp();
create trigger quiz_attempts_xp after insert on public.quiz_attempts
  for each row execute function public.award_quiz_xp();
