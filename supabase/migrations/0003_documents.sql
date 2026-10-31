-- FR-3: lecture PDFs -> summary + quiz (ADR 0008).
-- Clients may create, read and delete their documents but never update them:
-- status, summary and quiz are written only by the process-document Edge Function
-- (service role), so a student cannot forge a result.

create table public.documents (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id             uuid not null references public.courses(id) on delete cascade,
  title                 text not null check (length(trim(title)) > 0),
  -- Always inside the owner's folder, which is also what the Storage policies check.
  storage_path          text not null check (storage_path like user_id::text || '/%'),
  status                text not null default 'PROCESSING' check (status in ('PROCESSING', 'READY', 'FAILED')),
  fail_reason           text,
  page_count            integer,
  summary               text,
  quiz                  jsonb,
  -- Null until the function first claims the document; then the start of the latest run.
  claimed_at            timestamptz,
  created_at            timestamptz not null default now()
);

create table public.quiz_attempts (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  answers     jsonb not null,
  score       integer not null check (score >= 0),
  total       integer not null check (total > 0 and score <= total),
  created_at  timestamptz not null default now()
);

-- One row per processing run. Survives document deletion so deleting and
-- re-uploading cannot reset the 20-per-24h limit (FR-3.12). Service role only.
create table public.document_jobs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index documents_user_idx on public.documents (user_id, created_at desc);
create index quiz_attempts_doc_idx on public.quiz_attempts (document_id, created_at desc);
create index document_jobs_user_idx on public.document_jobs (user_id, created_at);

alter table public.documents enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.document_jobs enable row level security; -- no policies on purpose

create policy documents_select on public.documents
  for select to authenticated using (user_id = auth.uid());

create policy documents_delete on public.documents
  for delete to authenticated using (user_id = auth.uid());

create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'PROCESSING'
    and summary is null and quiz is null and fail_reason is null and page_count is null
    and exists (select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid())
  );

create policy attempts_select on public.quiz_attempts
  for select to authenticated using (user_id = auth.uid());

create policy attempts_insert on public.quiz_attempts
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = auth.uid() and d.status = 'READY'
    )
  );

-- Private bucket; PDF only, 10 MB (FR-3.2). Objects live under <user_id>/.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lectures', 'lectures', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy lectures_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'lectures' and (storage.foldername(name))[1] = auth.uid()::text);

create policy lectures_select on storage.objects
  for select to authenticated
  using (bucket_id = 'lectures' and (storage.foldername(name))[1] = auth.uid()::text);

create policy lectures_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'lectures' and (storage.foldername(name))[1] = auth.uid()::text);
