-- Test for migration 0028 (recordings bucket, documents.kind, claim_recording_run). Rolls back.
-- Success: the last notice reads "ALL RECORDING TESTS PASSED".

begin;

create function public._t_as(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  execute 'set local role authenticated';
end $$;

create function public._t_fails(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return true;
end $$;

create function public._t_error(q text) returns text language plpgsql as $$
begin
  execute q;
  return null;
exception when others then
  return sqlerrm;
end $$;

create function public._t_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'a@rec.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'b@rec.test');

select public._t_assert(
  (select not public and file_size_limit = 26214400 from storage.buckets where id = 'recordings'),
  'recordings bucket is private with a 25 MB limit');

create function public._t_claim(u uuid, d integer) returns text language sql as $$
  select public._t_error(format('select public.claim_recording_run(%L, %L)',
    u, ('00000000-0000-0000-0000-' || lpad(d::text, 12, '0'))::uuid)) $$;

select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 1) is null, 'first recording passes');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 2) is null, 'second recording passes');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 3) = 'RateLimited', 'third recording is RateLimited');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 1) is null, 'retry takes no new place');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 1) is null, 'third attempt passes');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 1) = 'TooManyAttempts', 'fourth attempt is refused');
select public._t_assert((select count(*) from public.recording_runs) = 4, 'refused runs are not recorded');
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e2', 4) is null, 'other user is not limited');

update public.recording_runs set created_at = now() - interval '25 hours';
select public._t_assert(public._t_claim('00000000-0000-0000-0000-0000000000e1', 3) is null, 'runs older than 24 h do not count');

-- Clients: own documents only may be AUDIO; the run log and the function are closed to them.
insert into public.courses (id, user_id, code, name) values
  ('00000000-0000-0000-0000-00000000c0e1', '00000000-0000-0000-0000-0000000000e1', 'CS1', 'Course');

select public._t_as('00000000-0000-0000-0000-0000000000e1');
select public._t_assert(not public._t_fails($q$insert into public.documents (course_id, title, storage_path, kind)
  values ('00000000-0000-0000-0000-00000000c0e1', 'Rec', '00000000-0000-0000-0000-0000000000e1/a.webm', 'AUDIO')$q$),
  'student can add an AUDIO document');
select public._t_assert(public._t_fails($q$insert into public.documents (course_id, title, storage_path, kind)
  values ('00000000-0000-0000-0000-00000000c0e1', 'Rec', '00000000-0000-0000-0000-0000000000e1/b.mp4', 'VIDEO')$q$),
  'unknown kind is refused');
select public._t_assert(public._t_fails('select * from public.recording_runs'), 'client cannot read recording_runs');
select public._t_assert(public._t_fails('delete from public.recording_runs'), 'client cannot delete recording_runs');
select public._t_assert(public._t_fails($q$select public.claim_recording_run(
  '00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-000000000009')$q$),
  'client cannot call claim_recording_run');
reset role;

-- The storage stub grants nothing, so only check that the three folder policies exist.
select public._t_assert((select count(*) from pg_policies where schemaname = 'storage'
  and policyname in ('recordings_insert', 'recordings_select', 'recordings_delete')) = 3, 'folder policies exist');

do $$ begin raise notice 'ALL RECORDING TESTS PASSED'; end $$;

rollback;
