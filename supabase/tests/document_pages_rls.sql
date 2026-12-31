-- Test for migration 0012 (document_pages). Rolls back.
-- Success: the last notice reads "ALL DOCUMENT PAGES TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000e1', 'a@pages.test'),
  ('00000000-0000-0000-0000-0000000000e2', 'b@pages.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0e1', '00000000-0000-0000-0000-0000000000e1', 'Algorithms', 'CS1');
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-00000000d0e1', '00000000-0000-0000-0000-0000000000e1',
   '00000000-0000-0000-0000-00000000c0e1', 'Lecture 1', '00000000-0000-0000-0000-0000000000e1/l1.pdf');
insert into public.document_pages (document_id, page_number, text) values
  ('00000000-0000-0000-0000-00000000d0e1', 1, 'first page'),
  ('00000000-0000-0000-0000-00000000d0e1', 2, '');

select public._t_assert(public._t_fails($q$insert into public.document_pages values ('00000000-0000-0000-0000-00000000d0e1', 1, 'again')$q$), 'one row per page');
select public._t_assert(public._t_fails($q$insert into public.document_pages values ('00000000-0000-0000-0000-00000000d0e1', 0, 'x')$q$), 'page numbers start at 1');

select public._t_as('00000000-0000-0000-0000-0000000000e1');
select public._t_assert((select count(*) from public.document_pages) = 2, 'owner reads own pages');
select public._t_assert(public._t_fails($q$insert into public.document_pages values ('00000000-0000-0000-0000-00000000d0e1', 3, 'forged')$q$), 'owner cannot insert');
select public._t_assert(public._t_fails($q$update public.document_pages set text = 'forged'$q$), 'owner cannot update');
select public._t_assert(public._t_fails($q$delete from public.document_pages$q$), 'owner cannot delete pages directly');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000e2');
select public._t_assert((select count(*) from public.document_pages) = 0, 'other user reads nothing');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000e1');
delete from public.documents where id = '00000000-0000-0000-0000-00000000d0e1';
reset role;
select public._t_assert((select count(*) from public.document_pages) = 0, 'pages deleted with the document');

do $$ begin raise notice 'ALL DOCUMENT PAGES TESTS PASSED'; end $$;

rollback;
