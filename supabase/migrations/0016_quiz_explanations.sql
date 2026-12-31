-- #126: cached explanations of quiz answers (ADR 0011). One per question of a lecture.
-- Written only by the explain-answer Edge Function (service role); the owner can read.

create table public.quiz_explanations (
  document_id    uuid not null references public.documents(id) on delete cascade,
  question_index integer not null check (question_index >= 0),
  explanation    text not null check (length(explanation) between 20 and 800),
  primary key (document_id, question_index)
);

alter table public.quiz_explanations enable row level security;
revoke all on table public.quiz_explanations from anon, authenticated;
grant select on table public.quiz_explanations to authenticated;

create policy quiz_explanations_select on public.quiz_explanations
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
