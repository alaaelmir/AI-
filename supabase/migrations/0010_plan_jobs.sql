-- NFR-12 / FR-2.12: each student may call generate-plan (generate or rebalance) at most 20
-- times per rolling 24 h. One row per run, written only by the Edge Function (service role).
-- Same idea as document_jobs; the limit lives in claim_plan_run so the count is atomic.

create table public.plan_jobs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index plan_jobs_user_idx on public.plan_jobs (user_id, created_at);

alter table public.plan_jobs enable row level security; -- no policies on purpose
revoke all on table public.plan_jobs from anon, authenticated;

-- Records this run first, then counts the last 24 h. The per-user advisory lock makes parallel
-- requests queue up, so each sees the others' rows and the limit fails closed. Over the limit it
-- raises 'RateLimited', which rolls the new row back: refused calls do not use up quota.
create function public.claim_plan_run(p_user uuid, p_max integer default 20) returns void
language plpgsql security definer set search_path = public as $$
declare
  used integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  insert into public.plan_jobs (user_id) values (p_user);
  select count(*) into used from public.plan_jobs
  where user_id = p_user and created_at > now() - interval '24 hours';
  if used > p_max then
    raise exception 'RateLimited';
  end if;
end $$;

revoke all on function public.claim_plan_run(uuid, integer) from public, anon, authenticated;
