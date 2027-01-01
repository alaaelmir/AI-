-- #127: an optional grade on an exam or assignment, 0 to 100. The weight already exists.
-- Numbered 0033 because the open assignment-steps branch already uses 0032.

alter table public.items
  add column grade numeric(5,2) check (grade is null or grade between 0 and 100);
