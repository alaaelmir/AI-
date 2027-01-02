-- Examples and definitions of a lecture (ADR 0023). One row per lecture.
-- Written only by the study-notes Edge Function (service role); the owner can read.

create table public.study_notes (
  document_id  uuid primary key references public.documents(id) on delete cascade,
  examples     jsonb not null check (jsonb_typeof(examples) = 'array'),
  definitions  jsonb not null check (jsonb_typeof(definitions) = 'array'),
  created_at   timestamptz not null default now()
);

alter table public.study_notes enable row level security;
revoke all on table public.study_notes from anon, authenticated;
grant select on table public.study_notes to authenticated;

create policy study_notes_select on public.study_notes
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
