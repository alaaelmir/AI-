-- FR-1.1: optional semester on a course (free text such as "Fall 2026").
-- Nullable, so existing rows stay valid; when set it is 1 to 40 characters after trimming.
-- courses keeps its owner-only policy (0001), so no new grants or policies are needed.

alter table public.courses
  add column semester text check (semester is null or length(btrim(semester)) between 1 and 40);
