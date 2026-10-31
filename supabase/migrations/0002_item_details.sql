-- FR-1.1..1.5: archive courses, assignment effort/weight/hours, exam duration/topics.

alter table public.courses
  add column archived boolean not null default false;

alter table public.items
  add column weight         numeric(5,2) check (weight is null or weight between 0 and 100),
  add column est_hours      numeric(5,1) check (est_hours is null or est_hours between 0 and 500),
  add column hours_logged   numeric(6,1) not null default 0 check (hours_logged >= 0),
  add column duration_min   integer check (duration_min is null or duration_min between 1 and 720),
  add column topics         text check (topics is null or length(topics) <= 500);
