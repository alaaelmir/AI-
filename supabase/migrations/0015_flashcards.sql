-- #91: flashcards made from a lecture, and the student's answers to them (ADR 0010).
-- Cards are written only by the generate-flashcards Edge Function (service role). The owner of the
-- lecture can read, reword and delete them, and records reviews.

create table public.flashcards (
  id          uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  position    integer not null check (position > 0),
  front       text not null check (length(btrim(front)) between 1 and 300),
  back        text not null check (length(btrim(back)) between 1 and 800),
  -- also stops two generations at once from saving two sets
  unique (document_id, position)
);

create table public.flashcard_reviews (
  id         uuid primary key default gen_random_uuid(),
  card_id    uuid not null references public.flashcards(id) on delete cascade,
  knew       boolean not null,
  created_at timestamptz not null default now()
);
create index flashcard_reviews_card_idx on public.flashcard_reviews (card_id, created_at);

alter table public.flashcards enable row level security;
alter table public.flashcard_reviews enable row level security;
revoke all on table public.flashcards, public.flashcard_reviews from anon, authenticated;
grant select, delete, update (front, back) on table public.flashcards to authenticated;
grant select, insert (card_id, knew) on table public.flashcard_reviews to authenticated;

create policy flashcards_select on public.flashcards
  for select to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
create policy flashcards_update on public.flashcards
  for update to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));
create policy flashcards_delete on public.flashcards
  for delete to authenticated
  using (exists (select 1 from public.documents d where d.id = document_id and d.user_id = auth.uid()));

-- The flashcards policy above already limits this subquery to the caller's own cards.
create policy flashcard_reviews_select on public.flashcard_reviews
  for select to authenticated
  using (exists (select 1 from public.flashcards c where c.id = card_id));
create policy flashcard_reviews_insert on public.flashcard_reviews
  for insert to authenticated
  with check (exists (select 1 from public.flashcards c where c.id = card_id));
