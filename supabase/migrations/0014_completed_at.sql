-- #107: the database records when items, study sessions and tasks are completed.
-- Rows finished before this migration keep a null time: it was never recorded.

alter table public.items add column completed_at timestamptz;
alter table public.study_sessions add column completed_at timestamptz;
alter table public.tasks add column completed_at timestamptz;

-- Both functions overwrite whatever the client sent. An update that leaves a row
-- complete keeps the original time.
create function public.set_completed_at_from_done() returns trigger
language plpgsql set search_path = public as $$
begin
  if not new.done then
    new.completed_at := null;
  elsif tg_op = 'UPDATE' and old.done then
    new.completed_at := old.completed_at;
  else
    new.completed_at := now();
  end if;
  return new;
end $$;

create function public.set_completed_at_from_status() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status <> 'DONE' then
    new.completed_at := null;
  elsif tg_op = 'UPDATE' and old.status = 'DONE' then
    new.completed_at := old.completed_at;
  else
    new.completed_at := now();
  end if;
  return new;
end $$;

create trigger items_completed_at before insert or update on public.items
  for each row execute function public.set_completed_at_from_done();
create trigger sessions_completed_at before insert or update on public.study_sessions
  for each row execute function public.set_completed_at_from_done();
create trigger tasks_completed_at before insert or update on public.tasks
  for each row execute function public.set_completed_at_from_status();
