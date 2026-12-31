-- #108: one row per chat question that reaches the model, for the daily limit (ADR 0012).
-- No text is stored. Service role only, like document_jobs.

create table public.chat_messages (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index chat_messages_user_idx on public.chat_messages (user_id, created_at);

alter table public.chat_messages enable row level security; -- no policies on purpose
revoke all on table public.chat_messages from anon, authenticated;
