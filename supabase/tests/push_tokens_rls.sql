-- Test for migration 0029 (push_tokens, register_push_token, claim_push_batch). Rolls back.
-- Success: the last notice reads "ALL PUSH TOKEN TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000f1', 'a@push.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'b@push.test');

select public._t_as('00000000-0000-0000-0000-0000000000f1');
select public._t_assert(not public._t_fails($q$select public.register_push_token('ExponentPushToken[aaa]')$q$), 'student registers a phone');
select public._t_assert(public._t_fails($q$select public.register_push_token('hello')$q$), 'a non-token is refused');
select public._t_assert(public._t_fails($q$insert into public.push_tokens (token, user_id)
  values ('ExponentPushToken[bbb]', '00000000-0000-0000-0000-0000000000f1')$q$), 'no direct insert');
select public._t_assert(public._t_fails('select * from public.claim_push_batch()'), 'client cannot claim a batch');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public._t_assert((select count(*) from public.push_tokens) = 0, 'others cannot see the token');
delete from public.push_tokens;
reset role;
select public._t_assert((select count(*) from public.push_tokens) = 1, 'others cannot delete the token');

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public.register_push_token('ExponentPushToken[aaa]');
reset role;
select public._t_assert((select user_id from public.push_tokens) = '00000000-0000-0000-0000-0000000000f2',
  'the token moves to the account that signed in');

insert into public.notifications (user_id, type, message, state, created_at) values
  ('00000000-0000-0000-0000-0000000000f2', 'DEADLINE', 'new', 'UNREAD', now()),
  ('00000000-0000-0000-0000-0000000000f2', 'DEADLINE', 'old', 'UNREAD', now() - interval '2 hours'),
  ('00000000-0000-0000-0000-0000000000f2', 'DEADLINE', 'seen', 'READ', now()),
  ('00000000-0000-0000-0000-0000000000f1', 'DEADLINE', 'no phone', 'UNREAD', now());
select public._t_assert((select count(*) from public.claim_push_batch()) = 1,
  'only a recent unread notification of a student with a phone is claimed');
select public._t_assert((select count(*) from public.claim_push_batch()) = 0, 'it is claimed once');

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public._t_assert(public._t_fails('update public.notifications set pushed_at = null'), 'client cannot reset pushed_at');
delete from public.push_tokens;
reset role;
select public._t_assert((select count(*) from public.push_tokens) = 0, 'sign-out removes the token');

do $$ begin raise notice 'ALL PUSH TOKEN TESTS PASSED'; end $$;

rollback;
