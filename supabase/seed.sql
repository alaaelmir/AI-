-- Demo data so every screen has something to show. Dev only.
-- Run in the Supabase SQL editor (or `supabase db reset` locally).
-- Seeds the account with email v_email, or the newest account if v_email is empty.
-- Safe to re-run: it first removes earlier demo courses (names ending in "[demo]").
-- Dates are relative to now(), so the dashboard always has overdue/due-soon/today rows.

do $$
declare
  v_email  text := '';
  v_user   uuid;
  v_algo   uuid;
  v_db     uuid;
  v_ai     uuid;
  v_exam1  uuid;
  v_exam2  uuid;
  v_today  timestamptz := date_trunc('day', now());
begin
  select id into v_user from auth.users
  where v_email = '' or email = v_email
  order by created_at desc limit 1;
  if v_user is null then
    raise exception 'No matching user. Register in the app first, or set v_email.';
  end if;

  delete from public.courses where user_id = v_user and name like '%[demo]';

  insert into public.courses (user_id, code, name) values (v_user, 'CS 301', 'Algorithms [demo]') returning id into v_algo;
  insert into public.courses (user_id, code, name) values (v_user, 'CS 340', 'Databases [demo]') returning id into v_db;
  insert into public.courses (user_id, code, name) values (v_user, 'CS 488', 'AI-First Software Engineering [demo]') returning id into v_ai;

  -- Assignments: one overdue, a few due this week, one later, one done.
  insert into public.items (user_id, course_id, type, title, due_at, est_hours, weight, hours_logged, done) values
    (v_user, v_algo, 'assignment', 'Problem set 3',        now() - interval '2 days',  6, 5,  2,   false),
    (v_user, v_db,   'assignment', 'ER diagram',           now() + interval '2 days',  4, 10, 1.5, false),
    (v_user, v_ai,   'assignment', 'Lab 6 report',         now() + interval '5 days',  5, 8,  0,   false),
    (v_user, v_algo, 'assignment', 'Problem set 4',        now() + interval '12 days', 6, 5,  0,   false),
    (v_user, v_db,   'assignment', 'SQL practice',         now() - interval '6 days',  3, 5,  3,   true);

  -- Exams: one this week-ish, one later (the Plan tab only offers upcoming exams).
  insert into public.items (user_id, course_id, type, title, due_at, duration_min, topics)
    values (v_user, v_algo, 'exam', 'Algorithms midterm', now() + interval '9 days', 90, 'sorting, graphs, dynamic programming')
    returning id into v_exam1;
  insert into public.items (user_id, course_id, type, title, due_at, duration_min, topics)
    values (v_user, v_db, 'exam', 'Databases midterm', now() + interval '16 days', 120, 'normalization, SQL joins, transactions')
    returning id into v_exam2;

  -- Study sessions at 13:00-17:00 UTC: inside 8-22 for UTC-4 .. UTC+5, before the exams.
  insert into public.study_sessions (user_id, exam_id, topic, starts_at, duration_minutes, done) values
    (v_user, v_exam1, 'Sorting algorithms',      v_today + interval '15 hours',               60, false),
    (v_user, v_exam1, 'Graph traversal',         v_today + interval '1 day 14 hours',         90, false),
    (v_user, v_exam1, 'Dynamic programming',     v_today + interval '3 days 14 hours',        90, false),
    (v_user, v_exam1, 'Practice exam',           v_today + interval '6 days 13 hours',        120, false),
    (v_user, v_exam2, 'Normalization',           v_today + interval '8 days 15 hours',        60, false),
    (v_user, v_exam2, 'SQL joins and subqueries',v_today + interval '10 days 14 hours',       90, false),
    (v_user, v_exam2, 'Transactions',            v_today + interval '13 days 15 hours',       60, false);
end $$;
