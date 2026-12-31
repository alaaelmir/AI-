-- Test for migration 0018 (chat_messages). Rolls back.
-- Success: the last notice reads "ALL CHAT LIMIT TESTS PASSED".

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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'a@chat.test');
insert into public.chat_messages (user_id) values ('00000000-0000-0000-0000-0000000000b1');

select public._t_as('00000000-0000-0000-0000-0000000000b1');
select public._t_assert(public._t_fails($q$select * from public.chat_messages$q$), 'student cannot read the counter');
select public._t_assert(public._t_fails($q$delete from public.chat_messages$q$), 'student cannot reset the limit');
select public._t_assert(public._t_fails($q$insert into public.chat_messages (user_id) values ('00000000-0000-0000-0000-0000000000b1')$q$), 'student cannot insert');
reset role;

delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1';
select public._t_assert((select count(*) from public.chat_messages) = 0, 'rows go with the account');

do $$ begin raise notice 'ALL CHAT LIMIT TESTS PASSED'; end $$;

rollback;
