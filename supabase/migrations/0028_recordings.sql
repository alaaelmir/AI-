-- Voice recordings to notes (#113, ADR 0013). A recording is a document of kind AUDIO: its
-- transcript is stored like lecture pages, so summary, quiz and chat work as for a PDF.

alter table public.documents
  add column kind text not null default 'PDF' check (kind in ('PDF', 'AUDIO')),
  -- The summary and quiz were made from parts of a transcript too long to send whole.
  add column sampled boolean not null default false;

-- Private. The audio is removed as soon as the transcript is saved.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recordings', 'recordings', false, 26214400,
  array['audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/webm']);

-- Each student only touches their own folder: recordings/<user_id>/...
create policy recordings_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);
create policy recordings_select on storage.objects for select to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);
create policy recordings_delete on storage.objects for delete to authenticated
  using (bucket_id = 'recordings' and (storage.foldername(name))[1] = auth.uid()::text);

-- One row per transcription attempt, written only by process-recording. No foreign key to
-- documents: deleting a recording does not give its place back.
create table public.recording_runs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  document_id uuid not null,
  created_at  timestamptz not null default now()
);

create index recording_runs_user_idx on public.recording_runs (user_id, created_at);

alter table public.recording_runs enable row level security; -- no policies on purpose
revoke all on table public.recording_runs from anon, authenticated;

-- 2 different recordings per student per rolling 24 h, and 3 attempts per recording, so a retry
-- does not take a second place but cannot send the same audio for ever. The per-user advisory
-- lock makes parallel requests queue up. Refusals raise, and record nothing.
create function public.claim_recording_run(p_user uuid, p_document uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.recording_runs where document_id = p_document) >= 3 then
    raise exception 'TooManyAttempts';
  end if;
  if (select count(distinct document_id) from public.recording_runs
      where user_id = p_user and document_id <> p_document
        and created_at > now() - interval '24 hours') >= 2 then
    raise exception 'RateLimited';
  end if;
  insert into public.recording_runs (user_id, document_id) values (p_user, p_document);
end $$;

revoke all on function public.claim_recording_run(uuid, uuid) from public, anon, authenticated;
