-- Demo data so every screen has something to show. Dev/demo only.
-- Run in the Supabase SQL editor (or `supabase db reset` locally). The editor runs as the
-- database owner, so RLS does not apply; the app still enforces it for the signed-in student.
--
-- Fill in the two emails below (both must already be registered in the app):
--   v_email   the account you present from. Empty = newest account.
--   v_email2  a teammate account for the group project. Empty = group project with only you.
-- Set v_wipe to true to delete ALL of the main account's courses first (cascades to items,
-- sessions, documents). Default false: only earlier "[demo]" data is replaced.
--
-- Safe to re-run: earlier demo courses (names ending "[demo]"), demo group projects and their
-- notifications are removed first. Dates are relative to now(), so re-run it on the morning of
-- the demo and the dashboard always has overdue / due-soon / today rows.
--
-- Plan tab story: Algorithms and Databases are "behind" (finished sessions, overdue ones, and
-- upcoming ones). Press Rebalance to move the unfinished work. AI-First has no sessions, so
-- Generate plan (topics: "agents, evaluation, prompting") shows a fresh plan. Use weekly hours 10.

do $$
declare
  v_email  text := 'imen.nasr05@gmail.com';
  v_email2 text := 'khadija.nasr@gmail.com';
  v_wipe   boolean := true;

  v_user   uuid;
  v_user2  uuid;
  v_algo   uuid;
  v_db     uuid;
  v_ai     uuid;
  v_exam1  uuid;
  v_exam2  uuid;
  v_exam3  uuid;
  v_proj   uuid;
  v_doc    uuid;
  v_today  timestamptz := date_trunc('day', now());
begin
  select id into v_user from auth.users
  where v_email = '' or lower(email) = lower(trim(v_email))
  order by created_at desc limit 1;
  if v_user is null then
    raise exception 'No matching user. Register in the app first, or set v_email.';
  end if;

  if v_email2 <> '' then
    select id into v_user2 from auth.users where lower(email) = lower(trim(v_email2));
    if v_user2 is null then
      raise exception 'No user with v_email2. The teammate must register in the app first.';
    end if;
    if v_user2 = v_user then
      raise exception 'v_email2 is the same account as v_email.';
    end if;
  end if;

  -- Clean up earlier demo data.
  delete from public.notifications
   where user_id in (v_user, coalesce(v_user2, v_user))
     and (dedupe_key like 'demo:%' or dedupe_key like 'deadline:%' or message like '%[demo]%');
  delete from public.group_projects where owner_id = v_user and title like '%[demo]';
  if v_wipe then
    -- Everything the account owns: courses (cascades to items, sessions, documents), group
    -- projects (cascades to members, tasks) and all its notifications.
    delete from public.group_projects where owner_id = v_user;
    delete from public.notifications where user_id = v_user;
    delete from public.courses where user_id = v_user;
  else
    delete from public.courses where user_id = v_user and name like '%[demo]';
  end if;

  insert into public.courses (user_id, code, name) values (v_user, 'CS 301', 'Algorithms [demo]') returning id into v_algo;
  insert into public.courses (user_id, code, name) values (v_user, 'CS 340', 'Databases [demo]') returning id into v_db;
  insert into public.courses (user_id, code, name) values (v_user, 'CS 488', 'AI-First Software Engineering [demo]') returning id into v_ai;

  -- Assignments: one overdue, one due in ~20h (gets a deadline alert), a few this week, one later, one done.
  insert into public.items (user_id, course_id, type, title, due_at, est_hours, weight, hours_logged, done) values
    (v_user, v_algo, 'assignment', 'Problem set 3',  now() - interval '2 days',  6, 5,  2,   false),
    (v_user, v_db,   'assignment', 'ER diagram',     now() + interval '20 hours', 4, 10, 1.5, false),
    (v_user, v_ai,   'assignment', 'Lab 6 report',   now() + interval '4 days',  5, 8,  0,   false),
    (v_user, v_algo, 'assignment', 'Problem set 4',  now() + interval '12 days', 6, 5,  0,   false),
    (v_user, v_db,   'assignment', 'SQL practice',   now() - interval '6 days',  3, 5,  3,   true);

  -- Exams. The Plan tab offers only upcoming ones.
  insert into public.items (user_id, course_id, type, title, due_at, duration_min, topics)
    values (v_user, v_algo, 'exam', 'Algorithms midterm', now() + interval '6 days', 90, 'sorting, graphs, dynamic programming')
    returning id into v_exam1;
  insert into public.items (user_id, course_id, type, title, due_at, duration_min, topics)
    values (v_user, v_db, 'exam', 'Databases midterm', now() + interval '12 days', 120, 'normalization, SQL joins, transactions')
    returning id into v_exam2;
  insert into public.items (user_id, course_id, type, title, due_at, duration_min, topics)
    values (v_user, v_ai, 'exam', 'AI-First Engineering midterm', now() + interval '9 days', 90, 'agents, evaluation, prompting')
    returning id into v_exam3;

  -- Study sessions at 13:00-17:00 UTC: inside 8-22 for UTC-4 .. UTC+5, before the exams.
  -- Algorithms + Databases: 3 finished, 3 overdue (behind schedule), 3 upcoming. AI-First: none.
  insert into public.study_sessions (user_id, exam_id, topic, starts_at, duration_minutes, done) values
    (v_user, v_exam1, 'Big-O and recurrences',    v_today - interval '4 days' + interval '14 hours', 60, true),
    (v_user, v_exam1, 'Divide and conquer',       v_today - interval '3 days' + interval '14 hours', 60, true),
    (v_user, v_exam2, 'Relational model and keys',v_today - interval '3 days' + interval '16 hours', 60, true),
    (v_user, v_exam1, 'Sorting algorithms',       v_today - interval '2 days' + interval '14 hours', 60, false),
    (v_user, v_exam1, 'Graph traversal',          v_today - interval '1 day'  + interval '14 hours', 90, false),
    (v_user, v_exam2, 'Normalization',            v_today - interval '1 day'  + interval '16 hours', 60, false),
    (v_user, v_exam1, 'Dynamic programming',      v_today + interval '1 day 14 hours',               90, false),
    (v_user, v_exam1, 'Practice exam',            v_today + interval '4 days 13 hours',             120, false),
    (v_user, v_exam2, 'SQL joins and subqueries', v_today + interval '5 days 15 hours',              90, false);

  -- A processed lecture, so the Lectures tab shows a summary and a quiz without waiting for the LLM.
  -- storage_path points at no real file; only deleting the document would try to remove it.
  insert into public.documents (user_id, course_id, title, storage_path, status, page_count, summary, quiz, claimed_at)
  values (
    v_user, v_algo, 'Lecture 5 - Dynamic programming',
    v_user::text || '/demo-lecture-5.pdf', 'READY', 18,
    'Dynamic programming solves a problem by breaking it into overlapping subproblems and storing each answer once. '
    || 'It applies when the problem has optimal substructure: the best solution is built from best solutions of smaller parts. '
    || 'Memoization works top-down and caches results of recursive calls; tabulation works bottom-up and fills a table in order. '
    || 'The Fibonacci numbers and the knapsack problem are the classic examples: naive recursion is exponential, '
    || 'while dynamic programming brings Fibonacci to O(n) time and knapsack to O(nW).',
    '[
      {"question":"What property must a problem have for dynamic programming to apply?",
       "options":["Overlapping subproblems and optimal substructure","Only a greedy choice at each step","A sorted input","A graph with no cycles"],"correct_index":0},
      {"question":"What does memoization do?",
       "options":["Fills a table bottom-up","Caches results of recursive calls","Sorts the subproblems","Removes recursion entirely"],"correct_index":1},
      {"question":"What is the time complexity of naive recursive Fibonacci?",
       "options":["O(n)","O(n log n)","O(n^2)","Exponential"],"correct_index":3},
      {"question":"Which approach is called tabulation?",
       "options":["Top-down with a cache","Bottom-up, filling a table in order","Divide and conquer","Randomized search"],"correct_index":1},
      {"question":"What is the running time of the dynamic programming knapsack for n items and capacity W?",
       "options":["O(n + W)","O(2^n)","O(nW)","O(n log W)"],"correct_index":2}
    ]'::jsonb,
    now() - interval '1 hour'
  ) returning id into v_doc;

  -- Group project. The creator becomes the first member through a trigger.
  insert into public.group_projects (owner_id, title, deadline, course_id, course_label)
    values (v_user, 'AI-First final project [demo]', now() + interval '10 days', v_ai, 'CS 488')
    returning id into v_proj;

  if v_user2 is not null then
    insert into public.project_members (project_id, user_id) values (v_proj, v_user2)
    on conflict do nothing;

    -- created_by is set explicitly: with no JWT here, auth.uid() would be null. The task_assigned
    -- trigger then notifies each assignee (skipped when you assign to yourself).
    insert into public.tasks (project_id, description, due_at, assignee_id, status, created_by) values
      (v_proj, 'Write the requirements and user stories',  now() - interval '1 day',  v_user,  'DONE',        v_user),
      (v_proj, 'Design the database schema and RLS',       now() + interval '2 days', v_user2, 'IN_PROGRESS', v_user),
      (v_proj, 'Build the study plan screen',              now() + interval '4 days', v_user2, 'TODO',        v_user),
      (v_proj, 'Prepare the demo script and slides',       now() + interval '6 days', v_user,  'TODO',        v_user2),
      (v_proj, 'Write tests for the validators',           now() + interval '7 days', v_user2, 'DONE',        v_user);
  end if;

  -- Notifications. The task ones come from the trigger above. Add a ready-lecture alert and run
  -- the same function the cron job runs, so the ER diagram (due in ~20h) raises a deadline alert.
  insert into public.notifications (user_id, type, message, dedupe_key)
  values (v_user, 'DOCUMENT_READY', 'Your summary and quiz for Lecture 5 - Dynamic programming are ready.', 'demo:doc:' || v_doc)
  on conflict (user_id, dedupe_key) do nothing;
  perform public.create_deadline_notifications();
end $$;

-- Shows what each account now owns. Check the email is the one you sign in with.
select u.email,
       (select count(*) from public.courses c where c.user_id = u.id)        as courses,
       (select count(*) from public.items i where i.user_id = u.id)          as items,
       (select count(*) from public.study_sessions s where s.user_id = u.id) as sessions,
       (select count(*) from public.group_projects g where g.owner_id = u.id) as projects
from auth.users u
order by u.created_at desc;
