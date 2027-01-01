-- #112: saved translations of a lecture's summary and quiz explanations (ADR 0016).
-- Written only by the translate-text Edge Function (service role); the owner can read.

create table public.translations (
  document_id    uuid not null references public.documents(id) on delete cascade,
  language       text not null check (language in ('fr', 'ar')),
  question_index integer not null check (question_index >= -1), -- -1 is the summary
  text           text not null check (length(text) between 1 and 9000),
  primary key (document_id, language, question_index)
);

alter table public.translations enable row level security;
revoke all on table public.translations from anon, authenticated;
grant select on table public.translations to authenticated;

create policy translations_select on public.translations
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
