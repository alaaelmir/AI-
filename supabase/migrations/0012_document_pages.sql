-- #106: the text of each lecture page, so chat answers can cite pages (ADR 0009).
-- Written only by the process-document Edge Function (service role); the owner can read.

create table public.document_pages (
  document_id uuid not null references public.documents(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  text        text not null, -- empty for a page without text, so numbering has no gaps
  primary key (document_id, page_number)
);

alter table public.document_pages enable row level security;
revoke all on table public.document_pages from anon, authenticated;
grant select on table public.document_pages to authenticated;

create policy document_pages_select on public.document_pages
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
