-- Runs the deadline scan every 15 minutes, so a reminder is at most 15 minutes late.
-- Separate from 0006 on purpose: if pg_cron is not available on this plan, only this file
-- fails. Enable it under Dashboard > Database > Extensions, then push again.

create extension if not exists pg_cron with schema pg_catalog;

-- Same name replaces the job, so re-running is safe.
select cron.schedule(
  'deadline-notifications',
  '*/15 * * * *',
  $$select public.create_deadline_notifications()$$
);
