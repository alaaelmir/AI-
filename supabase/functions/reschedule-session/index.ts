// POST { session_id, starts_at, tz_offset_minutes, day_start_hour, day_end_hour, weekly_hours? }
// Moves one unfinished study session after checking it against the student's other
// sessions and the exam date (FR-2.6). Reads go through the caller's JWT (RLS); the write
// uses the service role because clients cannot update starts_at (migration 0004).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { validateReschedule } from '../_shared/reschedule.ts';
import { studyLimits } from '../_shared/validate.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });


Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'MethodNotAllowed' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const sessionId: unknown = body?.session_id;
  const startsAt: unknown = body?.starts_at;
  const tz = body?.tz_offset_minutes ?? 0;
  const dayStart = body?.day_start_hour ?? 8;
  const dayEnd = body?.day_end_hour ?? 22;
  const weeklyHours: unknown = body?.weekly_hours;
  if (typeof sessionId !== 'string' || sessionId === '') return json({ error: 'session_id required' }, 400);
  if (typeof startsAt !== 'string' || Number.isNaN(Date.parse(startsAt))) {
    return json({ error: 'starts_at must be an ISO date-time' }, 400);
  }
  if (weeklyHours !== undefined && (typeof weeklyHours !== 'number' || !(weeklyHours > 0) || weeklyHours > 80)) {
    return json({ error: 'weekly_hours must be a number between 0 and 80' }, 400);
  }
  if (!Number.isInteger(tz) || tz < -840 || tz > 840) return json({ error: 'bad tz_offset_minutes' }, 400);
  if (!Number.isInteger(dayStart) || !Number.isInteger(dayEnd) || dayStart < 0 || dayEnd > 24 || dayEnd - dayStart < 2) {
    return json({ error: 'day_start_hour/day_end_hour must give a window of at least 2 hours' }, 400);
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: authErr } = await db.auth.getUser();
  if (authErr || !u.user) return json({ error: 'Unauthorized' }, 401);

  const { data: session, error: sErr } = await db
    .from('study_sessions')
    .select('id, exam_id, duration_minutes, done')
    .eq('id', sessionId)
    .maybeSingle();
  if (sErr) return json({ error: 'DbError' }, 500);
  if (!session) return json({ error: 'NotFound' }, 404);
  if (session.done) return json({ error: 'RescheduleRejected', reason: 'A finished session cannot be moved.' }, 422);

  const { data: exam, error: eErr } = await db.from('items').select('due_at').eq('id', session.exam_id).maybeSingle();
  if (eErr) return json({ error: 'DbError' }, 500);
  if (!exam) return json({ error: 'NotFound' }, 404);

  // Only sessions within a week of the target can overlap it or share its local day or week.
  const target = Date.parse(startsAt);
  const from = new Date(target - 7 * 86_400_000).toISOString();
  const to = new Date(target + 7 * 86_400_000).toISOString();
  const { data: others, error: oErr } = await db
    .from('study_sessions')
    .select('starts_at, duration_minutes')
    .neq('id', session.id)
    .gte('starts_at', from)
    .lte('starts_at', to);
  if (oErr) return json({ error: 'DbError' }, 500);

  const { data: busy, error: bErr } = await db.from('busy_times').select('weekday, start_minute, end_minute');
  if (bErr) return json({ error: 'DbError' }, 500);

  const { data: profile } = await db.from('profiles').select('emergency_study').eq('id', u.user.id).maybeSingle();
  const limits = studyLimits(profile?.emergency_study === true);

  const result = validateReschedule(
    {
      startsAt,
      durationMinutes: session.duration_minutes,
      examDueAt: exam.due_at,
      others: others ?? [],
      busy: busy ?? [],
      tzOffsetMinutes: tz,
      dayStartHour: dayStart,
      dayEndHour: dayEnd,
      maxDayMinutes: limits.maxDayMinutes,
      minBreakMinutes: limits.minBreakMinutes,
      weeklyMinutes: typeof weeklyHours === 'number' ? weeklyHours * 60 : undefined,
    },
    new Date(),
  );
  if (!result.ok) return json({ error: 'RescheduleRejected', reason: result.error }, 422);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // done = false again here: the student may have ticked it done since the read above.
  const { data: moved, error: uErr } = await admin
    .from('study_sessions')
    .update({ starts_at: result.startsAt })
    .eq('id', session.id)
    .eq('user_id', u.user.id)
    .eq('done', false)
    .select('id');
  if (uErr) return json({ error: 'DbError' }, 500);
  if (!moved || moved.length === 0) {
    return json({ error: 'RescheduleRejected', reason: 'A finished session cannot be moved.' }, 422);
  }

  return json({ starts_at: result.startsAt });
});
