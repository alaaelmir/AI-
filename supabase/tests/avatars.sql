-- Test for migration 0035 (profile photo bucket and profiles.avatar_path). Rolls back.
-- Success: the last notice reads "ALL AVATAR TESTS PASSED".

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
  if not ok then raise exception 'FAIL: %', label; end if;
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@example.com');

select public._t_assert(
  (select not public and file_size_limit = 2097152 from storage.buckets where id = 'avatars'),
  'avatars bucket is private with a 2 MB limit');

select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert(not public._t_fails(
  $q$update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000000a1/avatar'
     where id = '00000000-0000-0000-0000-0000000000a1'$q$),
  'owner can set their own avatar path');
select public._t_assert(public._t_fails(
  $q$update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000000b2/avatar'
     where id = '00000000-0000-0000-0000-0000000000a1'$q$),
  'avatar path must stay in the owner folder');
update public.profiles set avatar_path = '00000000-0000-0000-0000-0000000000a1/avatar'
  where id = '00000000-0000-0000-0000-0000000000b2';
reset role;
select public._t_assert(
  (select avatar_path from public.profiles where id = '00000000-0000-0000-0000-0000000000b2') is null,
  'another student keeps their own photo path');

select public._t_assert((select count(*) from pg_policies where schemaname = 'storage'
  and policyname in ('avatars_insert', 'avatars_select', 'avatars_update', 'avatars_delete')) = 4,
  'folder policies exist');

do $$ begin raise notice 'ALL AVATAR TESTS PASSED'; end $$;

rollback;
