-- FR-1.1: optional syllabus on a course (#81), typed or pasted once.
-- Nullable, so existing rows stay valid; when set it is 1 to 4000 characters after trimming.
-- courses keeps its owner-only policy (0001), so no new grants or policies are needed.

alter table public.courses
  add column syllabus text check (syllabus is null or length(btrim(syllabus)) between 1 and 4000);
