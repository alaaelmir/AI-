-- #115: finished focus sessions, for history and statistics. Owner only; rows are not edited.

create table public.focus_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  started_at    timestamptz not null check (started_at < now() + interval '1 day'),
  focus_minutes integer not null check (focus_minutes between 1 and 2160),
  completed     boolean not null,
  objective     text not null default '' check (length(objective) <= 200),
  -- A timer saved twice (a retry, or two open tabs) is one session.
  unique (user_id, started_at)
);

alter table public.focus_logs enable row level security;
create policy focus_logs_select on public.focus_logs for select to authenticated using (user_id = auth.uid());
create policy focus_logs_insert on public.focus_logs for insert to authenticated with check (user_id = auth.uid());
create policy focus_logs_delete on public.focus_logs for delete to authenticated using (user_id = auth.uid());

revoke all on table public.focus_logs from anon, authenticated;
grant select, delete on public.focus_logs to authenticated;
grant insert (started_at, focus_minutes, completed, objective) on public.focus_logs to authenticated;
