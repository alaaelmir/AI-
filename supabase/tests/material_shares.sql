-- Test for migration 0034 (material shares). Rolls back.
-- Success: the last notice reads "ALL MATERIAL SHARE TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000b1', 'owner@share.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'friend@share.test'),
  ('00000000-0000-0000-0000-0000000000b3', 'other@share.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0b1', '00000000-0000-0000-0000-0000000000b1', 'Algorithms', 'CS1');
insert into public.documents (id, user_id, course_id, title, storage_path, status, summary, quiz) values
  ('00000000-0000-0000-0000-00000000d0b1', '00000000-0000-0000-0000-0000000000b1',
   '00000000-0000-0000-0000-00000000c0b1', 'Lecture 1',
   '00000000-0000-0000-0000-0000000000b1/l1.pdf', 'READY', 'Heaps are trees.',
   '[{"question":"What is a heap?","options":["tree","list"],"correct_index":0}]');
insert into public.flashcards (document_id, position, front, back) values
  ('00000000-0000-0000-0000-00000000d0b1', 1, 'Heap', 'A tree');

select public._t_as('00000000-0000-0000-0000-0000000000b1');
select public._t_assert(
  public.share_material('00000000-0000-0000-0000-00000000d0b1', 'friend@share.test') is not null,
  'owner shares a ready lecture');
select public._t_assert(
  (select count(*) from public.list_document_shares('00000000-0000-0000-0000-00000000d0b1')) = 1,
  'owner sees the share');
select public.share_material('00000000-0000-0000-0000-00000000d0b1', 'FRIEND@share.test');
select public._t_assert(
  (select count(*) from public.list_document_shares('00000000-0000-0000-0000-00000000d0b1')) = 1,
  'sharing twice keeps one share');
select public._t_assert(public._t_fails($q$select public.share_material('00000000-0000-0000-0000-00000000d0b1', 'owner@share.test')$q$),
  'cannot share with yourself');
select public._t_assert(public._t_fails($q$insert into public.material_shares (recipient_id, document_id) values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000d0b1')$q$),
  'clients cannot insert a share directly');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b2');
select public._t_assert((select count(*) from public.shared_with_me()) = 1, 'recipient sees the shared lecture');
select public._t_assert((select summary from public.shared_with_me()) = 'Heaps are trees.', 'recipient reads the summary');
select public._t_assert((select quiz from public.shared_with_me()) is not null, 'recipient reads the quiz');
select public._t_assert((select cards from public.shared_with_me()) @> '[{"front":"Heap"}]', 'recipient reads the flashcards');
select public._t_assert((select count(*) from public.documents) = 0, 'recipient cannot read the document row');
select public._t_assert(
  not exists (select 1 from public.shared_with_me() s where s.title like '%/%'),
  'shared rows do not carry a storage path');
select public._t_assert(public._t_fails($q$select public.revoke_material((select share_id from public.shared_with_me()))$q$),
  'recipient cannot revoke');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b3');
select public._t_assert((select count(*) from public.shared_with_me()) = 0, 'another student sees nothing');
select public._t_assert(public._t_fails($q$select public.share_material('00000000-0000-0000-0000-00000000d0b1', 'friend@share.test')$q$),
  'another student cannot share the lecture');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b1');
select public.revoke_material((select id from public.list_document_shares('00000000-0000-0000-0000-00000000d0b1')));
select public._t_assert(
  (select count(*) from public.list_document_shares('00000000-0000-0000-0000-00000000d0b1')) = 0,
  'revoke hides the share from the owner list');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000b2');
select public._t_assert((select count(*) from public.shared_with_me()) = 0, 'revoke hides the lecture from the recipient');
reset role;

do $$ begin raise notice 'ALL MATERIAL SHARE TESTS PASSED'; end $$;

rollback;
