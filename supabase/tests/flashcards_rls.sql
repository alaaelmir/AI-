-- Test for migration 0015 (flashcards). Rolls back.
-- Success: the last notice reads "ALL FLASHCARD TESTS PASSED".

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
  ('00000000-0000-0000-0000-0000000000f1', 'a@cards.test'),
  ('00000000-0000-0000-0000-0000000000f2', 'b@cards.test');
insert into public.courses (id, user_id, name, code) values
  ('00000000-0000-0000-0000-00000000c0f1', '00000000-0000-0000-0000-0000000000f1', 'Algorithms', 'CS1');
insert into public.documents (id, user_id, course_id, title, storage_path) values
  ('00000000-0000-0000-0000-00000000d0f1', '00000000-0000-0000-0000-0000000000f1',
   '00000000-0000-0000-0000-00000000c0f1', 'Lecture 1', '00000000-0000-0000-0000-0000000000f1/l1.pdf');
insert into public.flashcards (id, document_id, position, front, back) values
  ('00000000-0000-0000-0000-00000000fc01', '00000000-0000-0000-0000-00000000d0f1', 1, 'What is a heap?', 'A priority tree.');

select public._t_assert(public._t_fails($q$insert into public.flashcards (document_id, position, front, back) values ('00000000-0000-0000-0000-00000000d0f1', 1, 'again', 'again')$q$), 'one card per position');

select public._t_as('00000000-0000-0000-0000-0000000000f1');
select public._t_assert((select count(*) from public.flashcards) = 1, 'owner reads own cards');
select public._t_assert(public._t_fails($q$insert into public.flashcards (document_id, position, front, back) values ('00000000-0000-0000-0000-00000000d0f1', 2, 'own', 'card')$q$), 'owner cannot insert cards');
update public.flashcards set front = 'What is a binary heap?';
select public._t_assert((select front from public.flashcards) = 'What is a binary heap?', 'owner rewords a card');
select public._t_assert(public._t_fails($q$update public.flashcards set front = '  '$q$), 'a card cannot be blanked');
select public._t_assert(public._t_fails($q$update public.flashcards set position = 9$q$), 'owner cannot change other columns');
insert into public.flashcard_reviews (card_id, knew) values ('00000000-0000-0000-0000-00000000fc01', true);
select public._t_assert((select count(*) from public.flashcard_reviews) = 1, 'owner records and reads a review');
select public._t_assert(public._t_fails($q$insert into public.flashcard_reviews (card_id, knew, created_at) values ('00000000-0000-0000-0000-00000000fc01', true, '2000-01-01')$q$), 'review time is set by the server');
reset role;

select public._t_as('00000000-0000-0000-0000-0000000000f2');
select public._t_assert((select count(*) from public.flashcards) = 0, 'other user reads no cards');
select public._t_assert((select count(*) from public.flashcard_reviews) = 0, 'other user reads no reviews');
select public._t_assert(public._t_fails($q$insert into public.flashcard_reviews (card_id, knew) values ('00000000-0000-0000-0000-00000000fc01', false)$q$), 'other user cannot review the card');
update public.flashcards set front = 'stolen';
delete from public.flashcards;
reset role;
select public._t_assert((select front from public.flashcards) = 'What is a binary heap?', 'other user cannot change or delete');

select public._t_as('00000000-0000-0000-0000-0000000000f1');
delete from public.flashcards;
reset role;
select public._t_assert((select count(*) from public.flashcard_reviews) = 0, 'reviews deleted with the card');

do $$ begin raise notice 'ALL FLASHCARD TESTS PASSED'; end $$;

rollback;
