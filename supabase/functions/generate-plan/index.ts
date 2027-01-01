// POST { exam_ids: string[], weekly_hours: number, rebalance?: boolean }
// Reads the caller's exams (RLS-scoped via their JWT), plans with the LLM or with rules (#53),
// validates the output, then replaces the caller's unfinished sessions for those exams.
// With rebalance, the same unfinished work is redistributed over the time left (FR-2.7).
// Each student gets 20 runs per rolling 24 h (NFR-12); over that it answers RateLimited 429.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { llmPlan } from '../_shared/llm-plan.ts';
import { rulePlan } from '../_shared/rule-plan.ts';
import { strategyName } from '../_shared/strategy.ts';
import { MAX_PLAN_RUNS_PER_DAY, studyLimits } from '../_shared/validate.ts';
import { PROVIDER_BUSY } from '../_shared/provider.ts';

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
  // Caller's own JWT: every query below is filtered by RLS.
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: authErr } = await db.auth.getUser();
  if (authErr || !u.user) return json({ error: 'Unauthorized' }, 401);

  const { data: profile } = await db.from('profiles').select('emergency_study').eq('id', u.user.id).maybeSingle();
  const limits = studyLimits(profile?.emergency_study === true);
  const maxDayMinutes = limits.maxDayMinutes;
  const minBreakMinutes = limits.minBreakMinutes;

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

  // Weekly classes and other busy times (RLS: the caller's own). Labels are not read.
  const { data: busy, error: busyErr } = await db.from('busy_times').select('weekday, start_minute, end_minute');
  if (busyErr) return json({ error: 'DbError' }, 500);

  // #53, ADR 0015: PLAN_STRATEGY picks the planner. Rules need no LLM settings.
  const strategy = strategyName(Deno.env.get('PLAN_STRATEGY'));
  if (!strategy) return json({ error: 'BadPlanStrategy' }, 500);
  let plan = rulePlan;
  if (strategy === 'llm') {
    const baseUrl = Deno.env.get('LLM_BASE_URL');
    const apiKey = Deno.env.get('LLM_API_KEY');
    const model = Deno.env.get('LLM_MODEL');
    if (!baseUrl || !apiKey || !model) return json({ error: 'LlmNotConfigured' }, 500);
    plan = llmPlan({ baseUrl, apiKey, model });
  }

  // NFR-12: 20 runs per rolling 24 h. claim_plan_run records this run first, then counts, and
  // refuses (rolling the row back) over the limit. It sits after every cheap check so bad
  // requests use no quota, and before the LLM call so a refused run costs nothing.
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { error: limitErr } = await admin.rpc('claim_plan_run', { p_user: u.user.id, p_max: MAX_PLAN_RUNS_PER_DAY });
  if (limitErr) {
    return limitErr.message.includes('RateLimited') ? json({ error: 'RateLimited' }, 429) : json({ error: 'DbError' }, 500);
  }

  const result = await plan({
    exams,
    rules: { weeklyHours, tzOffsetMinutes: tz, dayStartHour: dayStart, dayEndHour: dayEnd, maxDayMinutes, minBreakMinutes, busy: busy ?? [] },
    now,
    kept,
    owed: rebalance ? replaced : null,
    finishedTopics: [...new Set((all ?? []).filter((s) => chosen.has(s.exam_id) && s.done).map((s) => s.topic))],
    topics,
  });
  if (!result.ok && result.error === PROVIDER_BUSY) {
    // Give the run back: nothing was generated.
    const last = await admin.from('plan_jobs').select('id').eq('user_id', u.user.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (last.data) await admin.from('plan_jobs').delete().eq('id', last.data.id);
    return json({ error: PROVIDER_BUSY }, 503);
  }
  if (!result.ok) return json({ error: 'PlanGenerationFailed', reason: result.error }, 502);
  const { sessions } = result;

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
