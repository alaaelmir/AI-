-- Test for migration 0033 (item grade). Rolls back.
-- Success: the last notice reads "ALL ITEM GRADE TESTS PASSED".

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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@grade.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0a1', '00000000-0000-0000-0000-0000000000a1', 'Algorithms', 'CS1');
insert into public.items (id, user_id, course_id, type, title, due_at, weight) values
  ('00000000-0000-0000-0000-00000000a0a1', '00000000-0000-0000-0000-0000000000a1',
   '00000000-0000-0000-0000-00000000c0a1', 'assignment', 'Lab', '2027-02-01T12:00:00Z', 20);

select public._t_as('00000000-0000-0000-0000-0000000000a1');
update public.items set grade = 85 where id = '00000000-0000-0000-0000-00000000a0a1';
select public._t_assert((select grade from public.items) = 85, 'owner saves a grade');
select public._t_assert(public._t_fails($q$update public.items set grade = 101$q$), 'a grade cannot be over 100');
update public.items set grade = null;
select public._t_assert((select grade from public.items) is null, 'a grade can be cleared');
reset role;

do $$ begin raise notice 'ALL ITEM GRADE TESTS PASSED'; end $$;

rollback;
