-- Course details: professor name and a short description, so a course reads as the
-- student's own class at their university. Both optional; existing rows stay valid.
-- courses keeps its owner-only policy (0001), so no new grants or policies are needed.

alter table public.courses
  add column professor   text check (professor is null or length(professor) <= 120),
  add column description text check (description is null or length(description) <= 1000);
