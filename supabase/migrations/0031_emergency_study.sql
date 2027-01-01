-- #110: opt-in emergency study mode. The owner can turn it on. Planning and rescheduling
-- then allow a higher daily limit and require a break between sessions. Sleep hours stay
-- the student's own study window.

alter table public.profiles
  add column emergency_study boolean not null default false;

revoke update on table public.profiles from anon, authenticated;
grant update (emergency_study) on table public.profiles to authenticated;

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());
