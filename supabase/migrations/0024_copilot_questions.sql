-- #114: one row per copilot question that reaches the model, for the daily limit (ADR 0018).
-- No text is stored. Service role only, like chat_messages.

create table public.copilot_questions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index copilot_questions_user_idx on public.copilot_questions (user_id, created_at);

alter table public.copilot_questions enable row level security; -- no policies on purpose
revoke all on table public.copilot_questions from anon, authenticated;
