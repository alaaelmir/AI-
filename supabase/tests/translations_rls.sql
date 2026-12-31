-- Test for migration 0020 (translations). Rolls back.
-- Success: the last notice reads "ALL TRANSLATION TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000c1', 'a@tr.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'b@tr.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-0000000000c1', 'Algorithms', 'CS1');
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-00000000d0c1', '00000000-0000-0000-0000-0000000000c1',
   '00000000-0000-0000-0000-00000000c0c1', 'Lecture 1', '00000000-0000-0000-0000-0000000000c1/l1.pdf');
insert into public.translations values ('00000000-0000-0000-0000-00000000d0c1', 'fr', -1, 'Un résumé.');

select public._t_assert(public._t_fails($q$insert into public.translations values ('00000000-0000-0000-0000-00000000d0c1', 'de', -1, 'x')$q$), 'only the offered languages');

select public._t_as('00000000-0000-0000-0000-0000000000c1');
select public._t_assert((select count(*) from public.translations) = 1, 'owner reads own translations');
select public._t_assert(public._t_fails($q$insert into public.translations values ('00000000-0000-0000-0000-00000000d0c1', 'ar', -1, 'x')$q$), 'owner cannot insert');
select public._t_assert(public._t_fails($q$update public.translations set text = 'forged'$q$), 'owner cannot update');
select public._t_assert(public._t_fails($q$delete from public.translations$q$), 'owner cannot delete');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000c2');
select public._t_assert((select count(*) from public.translations) = 0, 'other user reads nothing');
reset role;

delete from public.documents where id = '00000000-0000-0000-0000-00000000d0c1';
select public._t_assert((select count(*) from public.translations) = 0, 'deleted with the lecture');

do $$ begin raise notice 'ALL TRANSLATION TESTS PASSED'; end $$;

rollback;
