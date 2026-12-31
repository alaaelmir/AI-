-- #117: reminders for coming exams, unfinished study sessions and falling behind, and a switch for
-- each notification type. The existing 15-minute job runs the new scan (see the end of this file).

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type in
  ('DEADLINE', 'TASK_ASSIGNED', 'DOCUMENT_READY', 'EXAM_SOON', 'MISSED_SESSION', 'BEHIND'));

-- No row means everything is on.
create table public.notification_settings (
  user_id        uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  deadline       boolean not null default true,
  task_assigned  boolean not null default true,
  document_ready boolean not null default true,
  exam_soon      boolean not null default true,
  missed_session boolean not null default true,
  behind         boolean not null default true
);

alter table public.notification_settings enable row level security;
revoke all on table public.notification_settings from anon, authenticated;
grant select, insert, update on table public.notification_settings to authenticated;

create policy notification_settings_owner on public.notification_settings
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- One gate for every producer: a type that is switched off is never stored.
create function public.drop_muted_notification() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.notification_settings s
             where s.user_id = new.user_id and (to_jsonb(s) ->> lower(new.type)) = 'false') then
    return null;
  end if;
  return new;
end $$;

create trigger notifications_muted before insert on public.notifications
  for each row execute function public.drop_muted_notification();

create function public.create_reminder_notifications() returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  total integer := 0;
begin
  -- Exams 1 to 3 days away; the last 24 hours belong to the deadline reminder.
  insert into public.notifications (user_id, type, message, dedupe_key)
  select i.user_id, 'EXAM_SOON',
         'Exam in the next 3 days: ' || i.title || ' (' || c.code || ')',
         'exam:' || i.id || ':' || extract(epoch from i.due_at)::bigint
  from public.items i
  join public.courses c on c.id = i.course_id
  where i.type = 'exam' and not i.done and not c.archived
    and i.due_at > now() + interval '24 hours'
    and i.due_at <= now() + interval '72 hours'
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  total := total + n;

  -- Sessions that ended in the last 24 hours. The key carries the start, so a moved session
  -- that is missed again is reminded again.
  insert into public.notifications (user_id, type, message, dedupe_key)
  select s.user_id, 'MISSED_SESSION',
         'Unfinished study session: ' || left(s.topic, 80) || ' (' || c.code || '). Finish it or move it.',
         'session:' || s.id || ':' || extract(epoch from s.starts_at)::bigint
  from public.study_sessions s
  join public.items i on i.id = s.exam_id
  join public.courses c on c.id = i.course_id
  where not s.done and not i.done and not c.archived
    and s.starts_at + make_interval(mins => s.duration_minutes) <= now()
    and s.starts_at + make_interval(mins => s.duration_minutes) > now() - interval '24 hours'
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  total := total + n;

  -- Falling behind: 3 unfinished sessions in 7 days, or 2 overdue items. Once per UTC week.
  insert into public.notifications (user_id, type, message, dedupe_key)
  with late as (
    select s.user_id, 1 as session, 0 as item
    from public.study_sessions s
    join public.items i on i.id = s.exam_id
    join public.courses c on c.id = i.course_id
    where not s.done and not i.done and not c.archived
      and s.starts_at + make_interval(mins => s.duration_minutes) <= now()
      and s.starts_at + make_interval(mins => s.duration_minutes) > now() - interval '7 days'
    union all
    select i.user_id, 0, 1
    from public.items i
    join public.courses c on c.id = i.course_id
    where not i.done and not c.archived and i.due_at < now()
  ), totals as (
    select user_id, sum(session) as sessions, sum(item) as items from late group by user_id
  )
  select user_id, 'BEHIND',
         'You are falling behind: ' || concat_ws(' and ',
           case when sessions > 0 then sessions || ' unfinished study session(s) this week' end,
           case when items > 0 then items || ' overdue deadline(s)' end) || '.',
         'behind:' || to_char(now() at time zone 'utc', 'IYYY-IW')
  from totals
  where sessions >= 3 or items >= 2
  on conflict (user_id, dedupe_key) do nothing;
  get diagnostics n = row_count;
  return total + n;
end $$;

revoke all on function public.create_reminder_notifications() from public, anon, authenticated;

-- The scheduled job already calls this function, so it now runs both scans. It still returns the
-- number of deadline reminders only.
create or replace function public.create_deadline_notifications() returns integer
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
  perform public.create_reminder_notifications();
  return n;
end $$;
