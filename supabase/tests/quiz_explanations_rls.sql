-- Test for migration 0016 (quiz_explanations). Rolls back.
-- Success: the last notice reads "ALL QUIZ EXPLANATION TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000a1', 'a@why.test'),
  ('00000000-0000-0000-0000-0000000000a2', 'b@why.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Algorithms', 'CS1');
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-00000000d0a1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-00000000c0a1', 'Lecture 1', '00000000-0000-0000-0000-0000000000a1/l1.pdf');
insert into public.quiz_explanations values ('00000000-0000-0000-0000-00000000d0a1', 0, 'Because the root holds the largest key.');

select public._t_as('00000000-0000-0000-0000-0000000000a1');
select public._t_assert((select count(*) from public.quiz_explanations) = 1, 'owner reads own explanations');
select public._t_assert(public._t_fails($q$insert into public.quiz_explanations values ('00000000-0000-0000-0000-00000000d0a1', 1, 'a forged explanation of twenty plus')$q$), 'owner cannot insert');
select public._t_assert(public._t_fails($q$update public.quiz_explanations set explanation = 'a forged explanation of twenty plus'$q$), 'owner cannot update');
select public._t_assert(public._t_fails($q$delete from public.quiz_explanations$q$), 'owner cannot delete, so the cache holds');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000a2');
select public._t_assert((select count(*) from public.quiz_explanations) = 0, 'other user reads nothing');
reset role;

delete from public.documents where id = '00000000-0000-0000-0000-00000000d0a1';
select public._t_assert((select count(*) from public.quiz_explanations) = 0, 'deleted with the lecture');

do $$ begin raise notice 'ALL QUIZ EXPLANATION TESTS PASSED'; end $$;

rollback;
