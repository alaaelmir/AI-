// #53: a plan without an LLM. Earliest exam first; each session goes on the least loaded day,
// closest to an even spread up to the exam. validatePlan decides whether a slot is legal, so the
// limits and busy times are defined in one place.
import type { PlanInput, SchedulingStrategy } from './strategy.ts';
import { MAX_SESSIONS, validatePlan, weekStart, type Session } from './validate.ts';

const SESSIONS_PER_EXAM = 6;
const SESSION_MINUTES = 60;
const STEP_MINUTES = 15;
const MAX_DAYS = 120;
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

type Job = { exam_id: string; topic: string; duration_minutes: number };

// The longest session that the daily cap, weekly cap and waking hours allow.
const longest = ({ rules }: PlanInput) =>
  Math.floor(Math.min(rules.maxDayMinutes, rules.weeklyHours * 60, (rules.dayEndHour - rules.dayStartHour) * 60, 480));

function jobsFor(input: PlanInput): Job[] {
  const byDue = [...input.exams].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at));
  const max = longest(input);
  if (input.owed) {
    return byDue.flatMap((e) =>
      input.owed!.filter((s) => s.exam_id === e.id).flatMap((s) => {
        const parts = Math.ceil(s.duration_minutes / max);
        const size = Math.floor(s.duration_minutes / parts);
        return Array.from({ length: parts }, (_, i) => ({
          exam_id: s.exam_id,
          topic: s.topic,
          duration_minutes: i < s.duration_minutes - size * parts ? size + 1 : size,
        }));
      }));
  }
  // Topics are one free text, so they can only be matched to an exam when there is one.
  const topics = byDue.length === 1 ? input.topics.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean) : [];
  const count = Math.max(SESSIONS_PER_EXAM, topics.length);
  return byDue.flatMap((e) =>
    Array.from({ length: count }, (_, i) => ({
      exam_id: e.id,
      topic: topics.length ? topics[i % topics.length] : `${e.title}: review ${i + 1}`,
      duration_minutes: Math.min(SESSION_MINUTES, max),
    })));
}

export const rulePlan: SchedulingStrategy = async (input) => {
  const { exams, rules, now } = input;
  const offset = rules.tzOffsetMinutes * MIN_MS;
  const today = Math.floor((now.getTime() - offset) / DAY_MS);
  // Older sessions cannot affect this week's caps or overlap a new session.
  const kept = input.kept.filter((k) => Date.parse(k.starts_at) > now.getTime() - 8 * DAY_MS);
  // Minutes per local day and week, to skip full ones without asking the validator.
  const load = new Map<number, number>();
  const weekLoad = new Map<number, number>();
  const book = (d: number, minutes: number) => {
    load.set(d, (load.get(d) ?? 0) + minutes);
    const week = weekStart(d * DAY_MS);
    weekLoad.set(week, (weekLoad.get(week) ?? 0) + minutes);
  };
  for (const k of kept) book(Math.floor((Date.parse(k.starts_at) - offset) / DAY_MS), k.duration_minutes);

  const noRoom = { ok: false, error: 'not enough free time before the exams' } as const;
  if (longest(input) < 5) return noRoom; // 5 minutes is the shortest session validatePlan accepts.
  const jobs = jobsFor(input);
  const total = new Map<string, number>();
  for (const j of jobs) total.set(j.exam_id, (total.get(j.exam_id) ?? 0) + 1);
  const seen = new Map<string, number>();
  const sessions: Session[] = [];

  for (const job of jobs) {
    if (sessions.length === MAX_SESSIONS) break;
    const index = seen.get(job.exam_id) ?? 0;
    seen.set(job.exam_id, index + 1);
    const due = Date.parse(exams.find((e) => e.id === job.exam_id)!.due_at);
    const span = Math.min(MAX_DAYS, Math.floor((due - offset) / DAY_MS) - today + 1);
    const ideal = today + ((index + 0.5) / total.get(job.exam_id)!) * span - 0.5;
    const days = Array.from({ length: span }, (_, i) => today + i).sort(
      (a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || Math.abs(a - ideal) - Math.abs(b - ideal) || a - b,
    );

    placing: for (const d of days) {
      if ((load.get(d) ?? 0) + job.duration_minutes > rules.maxDayMinutes) continue;
      if ((weekLoad.get(weekStart(d * DAY_MS)) ?? 0) + job.duration_minutes > rules.weeklyHours * 60) continue;
      for (let m = rules.dayStartHour * 60; m + job.duration_minutes <= rules.dayEndHour * 60; m += STEP_MINUTES) {
        const candidate = { ...job, starts_at: new Date(d * DAY_MS + m * MIN_MS + offset).toISOString() };
        if (!validatePlan({ sessions: [...sessions, candidate] }, exams, rules, now, kept).ok) continue;
        sessions.push(candidate);
        book(d, job.duration_minutes);
        break placing;
      }
    }
  }

  if (sessions.length === 0) return noRoom;
  sessions.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const owedMinutes = input.owed?.reduce((n, s) => n + s.duration_minutes, 0);
  const result = validatePlan({ sessions }, exams, rules, now, kept, owedMinutes);
  return result.ok || result.error !== 'total minutes outside owed range'
    ? result
    : noRoom;
};
