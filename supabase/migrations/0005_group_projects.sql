-- FR-4: group projects, members, tasks.
-- Access is by membership. Policies call is_project_member()/is_project_owner(), which are
-- security definer so a policy on project_members never recurses into itself.
-- Clients cannot insert members directly: only add_project_member() can, and only for the owner.

-- Profiles let members see each other's name/email. Read-only for clients: rows are written by
-- triggers on auth.users, so a name changed in the Profile tab (auth metadata) flows through.
create table public.profiles (
  id    uuid primary key references auth.users(id) on delete cascade,
  name  text not null default '',
  email text not null
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

create function public.sync_profile_name() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set name = coalesce(new.raw_user_meta_data->>'name', '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
create trigger on_auth_user_updated after update of raw_user_meta_data on auth.users
  for each row execute function public.sync_profile_name();

insert into public.profiles (id, name, email)
select id, coalesce(raw_user_meta_data->>'name', ''), coalesce(email, '') from auth.users
on conflict (id) do nothing;

create table public.group_projects (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title        text not null check (length(trim(title)) > 0 and length(title) <= 200),
  deadline     timestamptz not null,
  -- Members cannot read the owner's courses, so the code is copied for display.
  course_id    uuid references public.courses(id) on delete set null,
  course_label text check (course_label is null or length(course_label) <= 50),
  created_at   timestamptz not null default now()
);

create table public.project_members (
  project_id uuid not null references public.group_projects(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (project_id, user_id)
);

create table public.tasks (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.group_projects(id) on delete cascade,
  description text not null check (length(trim(description)) > 0 and length(description) <= 500),
  due_at      timestamptz not null,
  assignee_id uuid references auth.users(id) on delete set null,
  status      text not null default 'TODO' check (status in ('TODO', 'IN_PROGRESS', 'DONE')),
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index project_members_user_idx on public.project_members (user_id);
create index tasks_project_idx on public.tasks (project_id);
create index tasks_assignee_idx on public.tasks (assignee_id) where status <> 'DONE';

create function public.is_project_member(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.project_members where project_id = p and user_id = auth.uid());
$$;

create function public.is_project_owner(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_projects where id = p and owner_id = auth.uid());
$$;

-- The creator becomes the first member (FR-4.1).
create function public.add_owner_as_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.project_members (project_id, user_id) values (new.id, new.owner_id);
  return new;
end $$;

create trigger project_owner_member after insert on public.group_projects
  for each row execute function public.add_owner_as_member();

-- A removed member's tasks become unassigned rather than staying with someone outside the project.
create function public.unassign_removed_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.tasks set assignee_id = null where project_id = old.project_id and assignee_id = old.user_id;
  return old;
end $$;

create trigger member_removed after delete on public.project_members
  for each row execute function public.unassign_removed_member();

-- FR-4.2: owner adds a member by registered email.
create function public.add_project_member(p_project uuid, p_email text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not public.is_project_owner(p_project) then
    raise exception 'NotOwner' using errcode = '42501';
  end if;
  select id into v_user from public.profiles where lower(email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'UserNotFound' using errcode = 'P0002';
  end if;
  insert into public.project_members (project_id, user_id) values (p_project, v_user)
  on conflict do nothing;
end $$;

revoke all on function public.is_project_member(uuid), public.is_project_owner(uuid),
  public.add_project_member(uuid, text) from public, anon;
grant execute on function public.is_project_member(uuid), public.is_project_owner(uuid),
  public.add_project_member(uuid, text) to authenticated;

alter table public.profiles enable row level security;
alter table public.group_projects enable row level security;
alter table public.project_members enable row level security;
alter table public.tasks enable row level security;

-- You see yourself and people you share a project with.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1 from public.project_members mine
      join public.project_members theirs on theirs.project_id = mine.project_id
      where mine.user_id = auth.uid() and theirs.user_id = profiles.id
    )
  );

-- owner_id is listed so the creator can read the row back before the membership trigger's row exists.
create policy projects_select on public.group_projects
  for select to authenticated
  using (owner_id = auth.uid() or public.is_project_member(id));

create policy projects_insert on public.group_projects
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid()))
  );

create policy projects_delete on public.group_projects
  for delete to authenticated
  using (owner_id = auth.uid());

create policy members_select on public.project_members
  for select to authenticated
  using (public.is_project_member(project_id));

-- The owner can remove others, not themselves (they would orphan the project).
create policy members_delete on public.project_members
  for delete to authenticated
  using (public.is_project_owner(project_id) and user_id <> auth.uid());

create policy tasks_select on public.tasks
  for select to authenticated
  using (public.is_project_member(project_id));

-- FR-4.2 + FR-4.3: members create tasks once there are two members; the assignee must be a member.
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    public.is_project_member(project_id)
    and created_by = auth.uid()
    and status = 'TODO'
    and (select count(*) from public.project_members m where m.project_id = tasks.project_id) >= 2
    and (
      assignee_id is null
      or exists (select 1 from public.project_members m where m.project_id = tasks.project_id and m.user_id = tasks.assignee_id)
    )
  );

-- FR-4.4: the assignee or the owner changes status. Status is the only updatable column.
create policy tasks_update on public.tasks
  for update to authenticated
  using (assignee_id = auth.uid() or public.is_project_owner(project_id))
  with check (assignee_id = auth.uid() or public.is_project_owner(project_id));

create policy tasks_delete on public.tasks
  for delete to authenticated
  using (public.is_project_owner(project_id));

revoke update on public.tasks from authenticated;
grant update (status) on public.tasks to authenticated;
