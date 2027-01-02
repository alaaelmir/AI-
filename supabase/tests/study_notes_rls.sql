-- Test for migration 0035 (study notes). Rolls back.
-- Success: the last notice reads "ALL STUDY NOTES TESTS PASSED".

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

create function public._t_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if not ok then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000511', 'a@notes.test'),
  ('00000000-0000-0000-0000-000000000512', 'b@notes.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c511', '00000000-0000-0000-0000-000000000511', 'Design', 'CS5');
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-00000000d511', '00000000-0000-0000-0000-000000000511',
   '00000000-0000-0000-0000-00000000c511', 'Lecture 1', '00000000-0000-0000-0000-000000000511/l1.pdf');
insert into public.study_notes (document_id, examples, definitions) values
  ('00000000-0000-0000-0000-00000000d511', '[]', '[]');

select public._t_assert(public._t_fails($q$update public.study_notes set examples = '{}'$q$), 'examples must be a list');

select public._t_as('00000000-0000-0000-0000-000000000511');
select public._t_assert((select count(*) from public.study_notes) = 1, 'owner reads own notes');
select public._t_assert(public._t_fails($q$update public.study_notes set examples = '[1]'$q$), 'owner cannot change notes');
select public._t_assert(public._t_fails($q$delete from public.study_notes$q$), 'owner cannot delete notes');
reset role;

select public._t_as('00000000-0000-0000-0000-000000000512');
select public._t_assert((select count(*) from public.study_notes) = 0, 'other user reads no notes');
select public._t_assert(public._t_fails($q$insert into public.study_notes values ('00000000-0000-0000-0000-00000000d511', '[]', '[]')$q$), 'clients cannot insert notes');
reset role;

delete from public.documents where id = '00000000-0000-0000-0000-00000000d511';
select public._t_assert((select count(*) from public.study_notes) = 0, 'notes deleted with the lecture');

do $$ begin raise notice 'ALL STUDY NOTES TESTS PASSED'; end $$;

rollback;
