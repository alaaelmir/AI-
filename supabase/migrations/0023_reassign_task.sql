-- #122: the project owner can move a task that is not done to another member, or to nobody.
-- A function rather than an update grant: tasks_update also admits the assignee, who must not
-- be able to hand their own work to someone else.

create function public.reassign_task(p_task uuid, p_assignee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task for update;
  -- Same answer for a task that does not exist, so ids cannot be probed.
  if not found or not public.is_project_owner(v_task.project_id) then
    raise exception 'NotOwner' using errcode = '42501';
  end if;
  if v_task.status = 'DONE' then
    raise exception 'TaskDone' using errcode = 'P0001';
  end if;
  if p_assignee is not null and not exists (
    select 1 from public.project_members m where m.project_id = v_task.project_id and m.user_id = p_assignee
  ) then
    raise exception 'NotMember' using errcode = 'P0001';
  end if;
  update public.tasks set assignee_id = p_assignee where id = p_task;

  if p_assignee is not null and p_assignee <> auth.uid() and p_assignee is distinct from v_task.assignee_id then
    insert into public.notifications (user_id, type, message, dedupe_key)
    select p_assignee, 'TASK_ASSIGNED',
           coalesce(nullif(trim(p.name), ''), p.email, 'Someone')
             || ' assigned you "' || left(v_task.description, 80) || '" in ' || g.title,
           'task:' || v_task.id
    from public.group_projects g
    left join public.profiles p on p.id = auth.uid()
    where g.id = v_task.project_id
    on conflict (user_id, dedupe_key) do nothing;
  end if;
end $$;

revoke all on function public.reassign_task(uuid, uuid) from public, anon;
grant execute on function public.reassign_task(uuid, uuid) to authenticated;
