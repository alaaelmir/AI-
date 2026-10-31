-- FR-2.6: moving a session is checked on the server (overlap, 3 h daily cap, waking hours,
-- exam date) by the reschedule-session Edge Function, which writes with the service role.
-- Clients may still tick a session done, but can no longer change its time directly.
-- Inserting and deleting stay allowed: generate-plan uses them, and RLS keeps rows per owner.

revoke update on public.study_sessions from authenticated;
grant update (done) on public.study_sessions to authenticated;
