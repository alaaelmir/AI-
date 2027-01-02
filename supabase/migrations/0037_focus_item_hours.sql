-- A focus session can be for an assignment. Saving it adds the time to that assignment's
-- logged hours, in the same transaction, so a retry cannot count it twice or lose it.

alter table public.focus_logs add column item_id uuid references public.items(id) on delete set null;
create index focus_logs_item_idx on public.focus_logs (item_id);
grant insert (item_id) on public.focus_logs to authenticated;

-- Only the student's own assignment can be named.
drop policy focus_logs_insert on public.focus_logs;
create policy focus_logs_insert on public.focus_logs for insert to authenticated with check (
  user_id = auth.uid()
  and (item_id is null or exists (
    select 1 from public.items i where i.id = item_id and i.user_id = auth.uid() and i.type = 'assignment'
  ))
);

-- Runs as the caller, so RLS still applies. Hours have one decimal, so the running total is
-- rounded, not each session: three 25 minute sessions are 1.3 h, not 1.2.
create function public.add_focus_hours() returns trigger
language plpgsql set search_path = public as $$
declare
  total numeric;
begin
  -- Two sessions saved at once for one assignment take turns.
  perform 1 from public.items where id = new.item_id for update;
  select sum(focus_minutes) into total from public.focus_logs where item_id = new.item_id;
  update public.items
     set hours_logged = hours_logged + round(total / 60, 1) - round((total - new.focus_minutes) / 60, 1)
   where id = new.item_id;
  return null;
end $$;

create trigger focus_logs_hours after insert on public.focus_logs
  for each row when (new.item_id is not null) execute function public.add_focus_hours();
