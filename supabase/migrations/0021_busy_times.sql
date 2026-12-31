-- #120: weekly busy times (classes, work). Study plans and rescheduling keep sessions out of them.
-- Wall-clock times on the student's own clock; weekday 0 is Monday.

create table public.busy_times (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  label        text not null check (length(btrim(label)) between 1 and 60),
  weekday      integer not null check (weekday between 0 and 6),
  start_minute integer not null check (start_minute between 0 and 1439),
  end_minute   integer not null check (end_minute between 1 and 1440),
  check (end_minute > start_minute)
);
create index busy_times_user_idx on public.busy_times (user_id);

alter table public.busy_times enable row level security;
revoke all on table public.busy_times from anon, authenticated;
grant select, delete on table public.busy_times to authenticated;
grant insert (label, weekday, start_minute, end_minute) on table public.busy_times to authenticated;

create policy busy_times_owner on public.busy_times
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
