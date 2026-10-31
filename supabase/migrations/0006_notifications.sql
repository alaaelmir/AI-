-- FR-1.7, FR-4.6 and "document ready": in-app notifications.
-- Clients can read their own and mark them read, nothing else. Rows are created only by the
-- triggers and function below (all security definer), so nobody can notify another student.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  type       text not null check (type in ('DEADLINE', 'TASK_ASSIGNED', 'DOCUMENT_READY')),
  message    text not null,
  state      text not null default 'UNREAD' check (state in ('UNREAD', 'READ')),
  -- Makes producers idempotent: the same event never notifies the same student twice.
  dedupe_key text,
  created_at timestamptz not null default now()
);

create unique index notifications_dedupe_idx on public.notifications (user_id, dedupe_key);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

create policy notifications_select on public.notifications
  for select to authenticated using (user_id = auth.uid());

create policy notifications_update on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- State is the only column a client may change; there is no insert or delete policy.
revoke update on public.notifications from authenticated;
grant update (state) on public.notifications to authenticated;

-- FR-4.6: tell the assignee. Skipped when you assign a task to yourself (nothing to learn).
create function public.notify_task_assigned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, message, dedupe_key)
  select new.assignee_id, 'TASK_ASSIGNED',
         coalesce(nullif(trim(p.name), ''), p.email, 'Someone')
           || ' assigned you "' || left(new.description, 80) || '" in ' || g.title,
         'task:' || new.id
  from public.group_projects g
  left join public.profiles p on p.id = new.created_by
  where g.id = new.project_id
  on conflict (user_id, dedupe_key) do nothing;
  return new;
end $$;

create trigger task_assigned after insert on public.tasks
  for each row
  when (new.assignee_id is not null and new.assignee_id is distinct from new.created_by)
  execute function public.notify_task_assigned();

-- Document ready: fires on the transition into READY, so a retry that ends READY again after
-- FAILED notifies once, and re-saving a READY row does not.
create function public.notify_document_ready() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (user_id, type, message, dedupe_key)
  values (new.user_id, 'DOCUMENT_READY',
          'Your summary and quiz for ' || left(new.title, 100) || ' are ready.',
          'doc:' || new.id)
  on conflict (user_id, dedupe_key) do nothing;
  return new;
end $$;

create trigger document_ready after update of status on public.documents
  for each row
  when (new.status = 'READY' and old.status is distinct from 'READY')
  execute function public.notify_document_ready();

-- FR-1.7: one notification per open item due within the next 24 hours. The key carries the due
-- time, so an unchanged item never repeats and a rescheduled one notifies again. Items in
-- archived courses are skipped. Run on a schedule (0007); returns how many rows it created.
create function public.create_deadline_notifications() returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  insert into public.notifications (user_id, type, message, dedupe_key)
  select i.user_id, 'DEADLINE',
         'Due within 24 hours: ' || i.title || ' (' || c.code || ')',
         'deadline:' || i.id || ':' || extract(epoch from i.due_at)::bigint
  from public.items i
  join public.courses c on c.id = i.course_id
  where i.done = false
    and c.archived = false
    and i.due_at > now()
    and i.due_at <= now() + interval '24 hours'
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.create_deadline_notifications() from public, anon, authenticated;
