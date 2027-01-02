-- A mock exam can cover every course (ADR 0021): such an exam has no course.
-- Ownership still comes from user_id, which the policies use.
alter table public.mock_exams alter column course_id drop not null;
