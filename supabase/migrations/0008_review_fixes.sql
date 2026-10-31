-- Fixes from the backend code review.

-- 1. profiles.email follows the auth email, so add_project_member never resolves a stale address.
create function public.sync_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles
  set name = coalesce(new.raw_user_meta_data->>'name', ''),
      email = coalesce(new.email, '')
  where id = new.id;
  return new;
end $$;

drop trigger on_auth_user_updated on auth.users;
create trigger on_auth_user_updated after update of raw_user_meta_data, email on auth.users
  for each row execute function public.sync_profile();
drop function public.sync_profile_name();

-- 2. Only process-document may set claimed_at (a client-seeded value left documents stuck).
drop policy documents_insert on public.documents;
create policy documents_insert on public.documents
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'PROCESSING'
    and summary is null and quiz is null and fail_reason is null and page_count is null
    and claimed_at is null
    and exists (select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid())
  );

-- 3. A quiz attempt must match the document's quiz: one answer per question.
drop policy attempts_insert on public.quiz_attempts;
create policy attempts_insert on public.quiz_attempts
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and jsonb_typeof(answers) = 'array'
    and exists (
      select 1 from public.documents d
      where d.id = document_id and d.user_id = auth.uid() and d.status = 'READY'
        and jsonb_typeof(d.quiz) = 'array'
        and total = jsonb_array_length(d.quiz)
        and jsonb_array_length(answers) = total
    )
  );

-- 4. Replace a plan in one transaction. generate-plan used insert-then-delete, so a failed delete
-- left duplicates and two parallel calls could both write. This runs as the caller (RLS applies),
-- serializes per user, and refuses if the unfinished sessions are no longer the ones the plan was
-- validated against ('PlanChanged'); everything rolls back on any error.
create function public.replace_study_sessions(p_exam_ids uuid[], p_expected_ids uuid[], p_sessions jsonb)
returns void
language plpgsql security invoker set search_path = public as $$
declare
  v_current  uuid[];
  v_expected uuid[];
begin
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));

  select coalesce(array_agg(id order by id), '{}') into v_current
  from public.study_sessions where exam_id = any(p_exam_ids) and done = false;
  select coalesce(array_agg(x order by x), '{}') into v_expected from unnest(p_expected_ids) x;
  if v_current is distinct from v_expected then
    raise exception 'PlanChanged' using errcode = '40001';
  end if;

  delete from public.study_sessions where id = any(v_current);
  insert into public.study_sessions (exam_id, topic, starts_at, duration_minutes)
  select t.exam_id, t.topic, t.starts_at, t.duration_minutes
  from jsonb_to_recordset(p_sessions) as t(exam_id uuid, topic text, starts_at timestamptz, duration_minutes integer);
end $$;

revoke all on function public.replace_study_sessions(uuid[], uuid[], jsonb) from public, anon;
grant execute on function public.replace_study_sessions(uuid[], uuid[], jsonb) to authenticated;
