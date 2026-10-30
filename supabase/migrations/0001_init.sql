-- MVP schema: courses, items (exam/assignment), study_sessions.
-- Every row has one owner (user_id). RLS limits all access to that owner.

create table public.courses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  code       text not null check (length(trim(code)) > 0),
  name       text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id  uuid not null references public.courses(id) on delete cascade,
  type       text not null check (type in ('exam', 'assignment')),
  title      text not null check (length(trim(title)) > 0),
  due_at     timestamptz not null,
  done       boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.study_sessions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exam_id          uuid not null references public.items(id) on delete cascade,
  topic            text not null check (length(trim(topic)) > 0),
  starts_at        timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 480),
  done             boolean not null default false,
  created_at       timestamptz not null default now()
);

create index items_user_due_idx on public.items (user_id, due_at);
create index items_course_idx on public.items (course_id);
create index sessions_user_start_idx on public.study_sessions (user_id, starts_at);
create index sessions_exam_idx on public.study_sessions (exam_id);

alter table public.courses enable row level security;
alter table public.items enable row level security;
alter table public.study_sessions enable row level security;

create policy courses_owner on public.courses
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Parent must also belong to the caller, so a user cannot attach rows to
-- someone else's course/exam.
create policy items_owner on public.items
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.courses c where c.id = course_id and c.user_id = auth.uid())
  );

create policy sessions_owner on public.study_sessions
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.items i
      where i.id = exam_id and i.user_id = auth.uid() and i.type = 'exam'
    )
  );
