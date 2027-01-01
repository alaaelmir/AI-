-- #109: mock exams generated from a course's lecture text.
-- Questions, including the answer key, are written only by generate-exam (service role).
-- The owner can read the prompt and choices. The answer and explanation stay hidden until
-- submit-exam grades the attempt and stores the report.

create table public.mock_exams (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  course_id  uuid not null references public.courses(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index mock_exams_course_idx on public.mock_exams (course_id, created_at desc);

create table public.mock_exam_questions (
  id          uuid primary key default gen_random_uuid(),
  exam_id     uuid not null references public.mock_exams(id) on delete cascade,
  position    integer not null check (position > 0),
  kind        text not null check (kind in ('mcq', 'true_false', 'short')),
  prompt      text not null check (length(btrim(prompt)) between 1 and 300),
  choices     jsonb not null default '[]'::jsonb,
  answer      text not null check (length(btrim(answer)) between 1 and 400),
  explanation text not null check (length(btrim(explanation)) between 1 and 400),
  unique (exam_id, position)
);

create table public.mock_exam_attempts (
  id         uuid primary key default gen_random_uuid(),
  exam_id    uuid not null references public.mock_exams(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  score      integer not null check (score >= 0),
  total      integer not null check (total > 0),
  report     jsonb not null,
  created_at timestamptz not null default now(),
  check (score <= total)
);
create index mock_exam_attempts_exam_idx on public.mock_exam_attempts (exam_id, created_at desc);

-- Survives a deleted exam, so the daily limit cannot be reset by deleting one.
create table public.mock_exam_runs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index mock_exam_runs_user_idx on public.mock_exam_runs (user_id, created_at desc);

alter table public.mock_exams enable row level security;
alter table public.mock_exam_questions enable row level security;
alter table public.mock_exam_attempts enable row level security;
alter table public.mock_exam_runs enable row level security;

revoke all on table public.mock_exams, public.mock_exam_questions, public.mock_exam_attempts, public.mock_exam_runs
  from anon, authenticated;
grant select on table public.mock_exams to authenticated;
grant select (id, exam_id, position, kind, prompt, choices) on table public.mock_exam_questions to authenticated;
grant select on table public.mock_exam_attempts to authenticated;

create policy mock_exams_select on public.mock_exams
  for select to authenticated
  using (user_id = auth.uid());

create policy mock_exam_questions_select on public.mock_exam_questions
  for select to authenticated
  using (exists (select 1 from public.mock_exams e where e.id = exam_id and e.user_id = auth.uid()));

create policy mock_exam_attempts_select on public.mock_exam_attempts
  for select to authenticated
  using (user_id = auth.uid());
