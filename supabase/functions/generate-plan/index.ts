// POST { exam_ids: string[], weekly_hours: number, rebalance?: boolean }
// Reads the caller's exams (RLS-scoped via their JWT), asks the LLM for sessions,
// validates the output, then replaces the caller's unfinished sessions for those exams.
// With rebalance, the same unfinished work is redistributed over the time left (FR-2.7).
// Each student gets 20 runs per rolling 24 h (NFR-12); over that it answers RateLimited 429.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parseModelPlan } from '../_shared/plan-json.ts';
import { MAX_PLAN_RUNS_PER_DAY, MIN_OWED_RATIO, validatePlan, type Exam } from '../_shared/validate.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const ATTEMPTS = 2;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'MethodNotAllowed' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401);

  const body = await req.json().catch(() => null);
  const examIds: unknown = body?.exam_ids;
  const weeklyHours: unknown = body?.weekly_hours;
  if (!Array.isArray(examIds) || examIds.length === 0 || !examIds.every((i) => typeof i === 'string')) {
    return json({ error: 'exam_ids must be a non-empty array of ids' }, 400);
  }
  if (typeof weeklyHours !== 'number' || !(weeklyHours > 0) || weeklyHours > 80) {
    return json({ error: 'weekly_hours must be a number between 0 and 80' }, 400);
  }
  // Student-local rules. Defaults keep older clients working.
  const tz = body?.tz_offset_minutes ?? 0;
  const dayStart = body?.day_start_hour ?? 8;
  const dayEnd = body?.day_end_hour ?? 22;
  const rebalance = body?.rebalance === true;
  const topics = typeof body?.topics === 'string' ? body.topics.trim().slice(0, 500) : '';
  if (!Number.isInteger(tz) || tz < -840 || tz > 840) return json({ error: 'bad tz_offset_minutes' }, 400);
  if (!Number.isInteger(dayStart) || !Number.isInteger(dayEnd) || dayStart < 0 || dayEnd > 24 || dayEnd - dayStart < 2) {
    return json({ error: 'day_start_hour/day_end_hour must give a window of at least 2 hours' }, 400);
  }
  const maxDayMinutes = 180;

  // Caller's own JWT: every query below is filtered by RLS.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: authErr } = await db.auth.getUser();
  if (authErr || !u.user) return json({ error: 'Unauthorized' }, 401);

  const now = new Date();
  const { data: exams, error: examErr } = await db
    .from('items')
    .select('id, title, due_at')
    .eq('type', 'exam')
    .eq('done', false)
    .gt('due_at', now.toISOString())
    .in('id', examIds as string[]);
  if (examErr) return json({ error: 'DbError' }, 500);
  if (!exams || exams.length === 0) return json({ error: 'NoUpcomingExams' }, 422);

  // Unfinished sessions of the chosen exams are replaced; everything else stays and constrains the plan.
  const { data: all, error: allErr } = await db
    .from('study_sessions')
    .select('id, exam_id, topic, starts_at, duration_minutes, done');
  if (allErr) return json({ error: 'DbError' }, 500);
  const chosen = new Set(exams.map((e) => e.id));
  const replaced = (all ?? []).filter((s) => chosen.has(s.exam_id) && !s.done);
  const kept = (all ?? []).filter((s) => !(chosen.has(s.exam_id) && !s.done));
  if (rebalance && replaced.length === 0) return json({ error: 'NothingToRebalance' }, 422);
  const owedMinutes = rebalance ? replaced.reduce((n, s) => n + s.duration_minutes, 0) : undefined;

  // Weekly classes and other busy times (RLS: the caller's own). Labels are never sent to the model.
  const { data: busy, error: busyErr } = await db.from('busy_times').select('weekday, start_minute, end_minute');
  if (busyErr) return json({ error: 'DbError' }, 500);
  const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const busyText = (busy ?? [])
    .map((b) => `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][b.weekday]} ${clock(b.start_minute)}-${clock(b.end_minute)}`)
    .join(', ');

  const baseUrl = Deno.env.get('LLM_BASE_URL');
  const apiKey = Deno.env.get('LLM_API_KEY');
  const model = Deno.env.get('LLM_MODEL');
  if (!baseUrl || !apiKey || !model) return json({ error: 'LlmNotConfigured' }, 500);

  // NFR-12: 20 runs per rolling 24 h. claim_plan_run records this run first, then counts, and
  // refuses (rolling the row back) over the limit. It sits after every cheap check so bad
  // requests use no quota, and before the LLM call so a refused run costs nothing.
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { error: limitErr } = await admin.rpc('claim_plan_run', { p_user: u.user.id, p_max: MAX_PLAN_RUNS_PER_DAY });
  if (limitErr) {
    return limitErr.message.includes('RateLimited') ? json({ error: 'RateLimited' }, 429) : json({ error: 'DbError' }, 500);
  }

  // getTimezoneOffset sign: UTC+1 is -60. Show the model "UTC+01:00".
  const sign = tz <= 0 ? '+' : '-';
  const abs = Math.abs(tz);
  const utcLabel = `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  const prompt = [
    `Today is ${now.toISOString()}. The student's timezone is ${utcLabel}.`,
    `Weekly limit: at most ${weeklyHours} hours per calendar week (Mon-Sun, student-local). Daily limit: at most ${maxDayMinutes / 60} hours per day.`,
    `Only schedule sessions that start at or after ${dayStart}:00 and end by ${dayEnd}:00 student-local time. Never schedule at night.`,
    ...(busyText
      ? [`Busy every week, student-local time: ${busyText}. No session may overlap these. They do not count toward the limits.`]
      : []),
    'Create dated study sessions for these exams. Every session must END before its exam time. Use only future times. Output starts_at in UTC.',
    `Already booked (do not overlap, and count toward the limits): ${JSON.stringify(
      kept.filter((s) => Date.parse(s.starts_at) > now.getTime()).slice(0, 60)
        .map((s) => ({ starts_at: s.starts_at, duration_minutes: s.duration_minutes })),
    )}`,
    ...(rebalance
      ? [
          'REBALANCE: the student fell behind. Reschedule exactly this unfinished work (some sessions may be in the past):',
          JSON.stringify(replaced.map((s) => ({ exam_id: s.exam_id, topic: s.topic, duration_minutes: s.duration_minutes }))),
          `Cover every one of those topics; you may split or merge sessions. Total session time must be between ${Math.ceil(owedMinutes! * MIN_OWED_RATIO)} and ${owedMinutes} minutes. Do not add new topics.`,
          `Topics already finished (do not repeat): ${JSON.stringify([...new Set((all ?? []).filter((s) => chosen.has(s.exam_id) && s.done).map((s) => s.topic))].slice(0, 40))}`,
        ]
      : []),
    ...(rebalance
      ? []
      : [
          topics
            ? `Topics to cover (spread them across sessions, one specific topic per session): ${topics}`
            : 'Give each session a specific, descriptive topic (not just the exam title).',
        ]),
    'Exams (JSON): ' + JSON.stringify(exams.map((e) => ({ exam_id: e.id, title: e.title, due_at: e.due_at }))),
    'Reply with JSON only: {"sessions":[{"exam_id":string,"topic":string,"starts_at":ISO-8601 UTC,"duration_minutes":integer 5-480}]}',
  ].join('\n');

  let sessions = null;
  let reason = 'response was not JSON';
  for (let attempt = 0; attempt < ATTEMPTS && !sessions; attempt++) {
    const attemptPrompt = attempt === 0
      ? prompt
      : `${prompt}\nYour previous answer was rejected: ${reason}. Return a corrected JSON object.`;
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_completion_tokens: 4096,
          // This model spends tokens on reasoning. Keep that short so the JSON fits.
          reasoning_effort: 'low',
          include_reasoning: false,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'user', content: `You are a study planner. Output valid JSON only.\n${attemptPrompt}` },
          ],
        }),
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        reason = `the AI service returned ${res.status}`;
        continue;
      }
      const content = (await res.json())?.choices?.[0]?.message?.content;
      const parsed = parseModelPlan(content);
      if (!parsed) {
        reason = 'response was not JSON';
        continue;
      }
      const result = validatePlan(
        parsed,
        exams as Exam[],
        { weeklyHours, tzOffsetMinutes: tz, dayStartHour: dayStart, dayEndHour: dayEnd, maxDayMinutes, busy: busy ?? [] },
        new Date(),
        kept,
        owedMinutes,
      );
      if (result.ok) sessions = result.sessions;
      else reason = result.error;
    } catch {
      reason = 'the AI service did not respond';
    }
  }
  if (!sessions) return json({ error: 'PlanGenerationFailed', reason }, 502);

  // Replace only unfinished sessions; finished ones stay as history. One transaction: it either
  // swaps the plan or changes nothing, and refuses ('PlanChanged') if the unfinished sessions are
  // no longer the ones this plan was validated against, e.g. a parallel request got there first.
  const { error: swapErr } = await db.rpc('replace_study_sessions', {
    p_exam_ids: exams.map((e) => e.id),
    p_expected_ids: replaced.map((r) => r.id),
    p_sessions: sessions,
  });
  if (swapErr) {
    const changed = swapErr.message.includes('PlanChanged');
    return json({ error: changed ? 'PlanChanged' : 'DbError' }, changed ? 409 : 500);
  }

  return json({ sessions });
});
