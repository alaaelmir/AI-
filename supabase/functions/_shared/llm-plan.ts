// The LLM planner (ADR 0007) as a SchedulingStrategy. It validates and never repairs; one retry.
import { parseModelPlan } from './plan-json.ts';
import type { SchedulingStrategy } from './strategy.ts';
import { MIN_OWED_RATIO, validatePlan, type Session } from './validate.ts';
import { PROVIDER_BUSY, rateLimited } from './provider.ts';

const ATTEMPTS = 2;

export type LlmConfig = { baseUrl: string; apiKey: string; model: string };

export const llmPlan = ({ baseUrl, apiKey, model }: LlmConfig): SchedulingStrategy => async (input) => {
  const { exams, rules, now, kept, owed: replaced, finishedTopics, topics } = input;
  const { weeklyHours, tzOffsetMinutes: tz, dayStartHour: dayStart, dayEndHour: dayEnd, maxDayMinutes } = rules;
  const rebalance = replaced !== null;
  const owedMinutes = replaced?.reduce((n, x) => n + x.duration_minutes, 0);
  const clock = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const busyText = (rules.busy ?? [])
    .map((b) => `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][b.weekday]} ${clock(b.start_minute)}-${clock(b.end_minute)}`)
    .join(', ');

  // getTimezoneOffset sign: UTC+1 is -60. Show the model "UTC+01:00".
  const sign = tz <= 0 ? '+' : '-';
  const abs = Math.abs(tz);
  const utcLabel = `UTC${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  const prompt = [
    `Today is ${now.toISOString()}. The student's timezone is ${utcLabel}.`,
    `Weekly limit: at most ${weeklyHours} hours per calendar week (Mon-Sun, student-local). Daily limit: at most ${maxDayMinutes / 60} hours per day.`,
    `Only schedule sessions that start at or after ${dayStart}:00 and end by ${dayEnd}:00 student-local time. Never schedule at night.`,
    ...((rules.minBreakMinutes ?? 0) > 0
      ? [`Leave at least ${rules.minBreakMinutes} minutes between sessions. Prioritise the exam topics that are weakest or closest.`]
      : []),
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
          JSON.stringify(replaced!.map((s) => ({ exam_id: s.exam_id, topic: s.topic, duration_minutes: s.duration_minutes }))),
          `Cover every one of those topics; you may split or merge sessions. Total session time must be between ${Math.ceil(owedMinutes! * MIN_OWED_RATIO)} and ${owedMinutes} minutes. Do not add new topics.`,
          `Topics already finished (do not repeat): ${JSON.stringify(finishedTopics.slice(0, 40))}`,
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

  let sessions: Session[] | null = null;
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
      if (rateLimited(res)) return { ok: false, error: PROVIDER_BUSY };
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
      const result = validatePlan(parsed, exams, rules, new Date(), kept, owedMinutes);
      if (result.ok) sessions = result.sessions;
      else reason = result.error;
    } catch {
      reason = 'the AI service did not respond';
    }
  }
  return sessions ? { ok: true, sessions } : { ok: false, error: reason };
};
