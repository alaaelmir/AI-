-- #111: steps of an assignment, saved only after the student confirms them.
-- A step cannot be due after the assignment. Owner-only RLS.

create table public.assignment_subtasks (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  item_id    uuid not null references public.items(id) on delete cascade,
  title      text not null check (length(btrim(title)) between 1 and 200),
  due_at     timestamptz not null,
  done       boolean not null default false,
  position   integer not null check (position > 0),
  unique (item_id, position)
);
create index assignment_subtasks_item_idx on public.assignment_subtasks (item_id, position);

create function public.subtask_before_assignment() returns trigger
language plpgsql as $$
declare
  due timestamptz;
  kind text;
  owner uuid;
begin
  select due_at, type, user_id into due, kind, owner from public.items where id = new.item_id;
  if kind is distinct from 'assignment' or owner is distinct from new.user_id then
    raise exception 'subtask must belong to the owner''s assignment';
  end if;
  if new.due_at > due then
    raise exception 'subtask cannot be due after the assignment';
  end if;
  return new;
end $$;

create trigger assignment_subtasks_check
  before insert or update on public.assignment_subtasks
  for each row execute function public.subtask_before_assignment();

alter table public.assignment_subtasks enable row level security;
revoke all on table public.assignment_subtasks from anon, authenticated;
grant select, insert (item_id, title, due_at, position), update (title, due_at, done), delete
  on table public.assignment_subtasks to authenticated;

create policy assignment_subtasks_all on public.assignment_subtasks
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
