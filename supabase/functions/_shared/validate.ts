// Pure validation of an LLM-proposed study plan. No Deno/Node APIs, so it is
// testable with `node --test` and importable from the Edge Function.
import { clashesBusy, type Busy } from './busy.ts';

export type Exam = { id: string; due_at: string };

export type Session = {
  exam_id: string;
  topic: string;
  starts_at: string;
  duration_minutes: number;
};

export type Rules = {
  weeklyHours: number;
  // Same sign as JS getTimezoneOffset(): minutes to ADD to local time to get UTC.
  tzOffsetMinutes: number;
  // Sessions must start at/after dayStartHour and end by dayEndHour (local time).
  dayStartHour: number;
  dayEndHour: number;
  maxDayMinutes: number;
  // Weekly times no session may fall in. They are not study, so no cap counts them.
  busy?: Busy[];
  // Emergency study (#110): minutes that must stay free between sessions. 0 or omitted: no break.
  minBreakMinutes?: number;
};

export const NORMAL_DAY_MINUTES = 180;
export const EMERGENCY_DAY_MINUTES = 300;
export const EMERGENCY_BREAK_MINUTES = 10;

export function studyLimits(emergency: boolean): { maxDayMinutes: number; minBreakMinutes: number } {
  return emergency
    ? { maxDayMinutes: EMERGENCY_DAY_MINUTES, minBreakMinutes: EMERGENCY_BREAK_MINUTES }
    : { maxDayMinutes: NORMAL_DAY_MINUTES, minBreakMinutes: 0 };
}

// A session that stays on the calendar and constrains the new ones: finished sessions and
// unfinished sessions of exams that are not being (re)planned.
export type Slot = { starts_at: string; duration_minutes: number };

export const MAX_SESSIONS = 60;
// Rebalance must keep the owed workload: not silently grow, and not shrink below this share.
export const MIN_OWED_RATIO = 0.8;
export const MAX_PLAN_RUNS_PER_DAY = 20; // NFR-12, FR-2.12
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

// Monday 00:00 of the week containing t. Works on a timestamp already shifted to local time.
export function weekStart(t: number): number {
  const day = new Date(t).getUTCDay(); // 0 = Sunday
  const sinceMonday = (day + 6) % 7;
  return Math.floor(t / DAY_MS) * DAY_MS - sinceMonday * DAY_MS;
}

export type Result = { ok: true; sessions: Session[] } | { ok: false; error: string };

// Rejects the whole plan on the first violation. Never repairs model output.
// `kept` sessions count toward the daily/weekly caps and may not be overlapped.
// `owedMinutes` (rebalance only) bounds the total length of the new sessions.
export function validatePlan(
  raw: unknown,
  exams: Exam[],
  rules: Rules,
  now: Date,
  kept: Slot[] = [],
  owedMinutes?: number,
): Result {
  const list = (raw as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: 'sessions missing or empty' };
  if (list.length > MAX_SESSIONS) return { ok: false, error: 'too many sessions' };

  const dueById = new Map(exams.map((e) => [e.id, new Date(e.due_at).getTime()]));
  const perWeekMin = new Map<number, number>();
  const perDayMin = new Map<number, number>();
  const sessions: Session[] = [];
  const taken: [number, number][] = [];

  for (const k of kept) {
    const start = Date.parse(k.starts_at);
    const local = start - rules.tzOffsetMinutes * MIN_MS;
    const day = Math.floor(local / DAY_MS);
    const wk = weekStart(local);
    perDayMin.set(day, (perDayMin.get(day) ?? 0) + k.duration_minutes);
    perWeekMin.set(wk, (perWeekMin.get(wk) ?? 0) + k.duration_minutes);
    taken.push([start, start + k.duration_minutes * MIN_MS]);
  }
  let newMinutes = 0;

  for (const s of list as Record<string, unknown>[]) {
    if (typeof s?.exam_id !== 'string' || !dueById.has(s.exam_id)) return { ok: false, error: 'unknown exam_id' };
    if (typeof s.topic !== 'string' || s.topic.trim() === '') return { ok: false, error: 'empty topic' };
    const dur = s.duration_minutes;
    if (typeof dur !== 'number' || !Number.isInteger(dur) || dur < 5 || dur > 480) {
      return { ok: false, error: 'bad duration' };
    }
    if (typeof s.starts_at !== 'string') return { ok: false, error: 'bad starts_at' };
    const start = Date.parse(s.starts_at);
    if (Number.isNaN(start)) return { ok: false, error: 'bad starts_at' };
    if (start < now.getTime()) return { ok: false, error: 'session in the past' };
    if (start + dur * MIN_MS > dueById.get(s.exam_id)!) return { ok: false, error: 'session ends after exam date' };

    // Shift to the student's local clock so hours, days and weeks mean what they expect.
    const local = start - rules.tzOffsetMinutes * MIN_MS;
    const startMin = (((local % DAY_MS) + DAY_MS) % DAY_MS) / MIN_MS;
    if (startMin < rules.dayStartHour * 60 || startMin + dur > rules.dayEndHour * 60) {
      return { ok: false, error: 'session outside waking hours' };
    }

    if (clashesBusy(start, dur, rules.tzOffsetMinutes, rules.busy ?? [])) {
      return { ok: false, error: 'session during a busy time' };
    }

    const end = start + dur * MIN_MS;
    if (taken.some(([a, b]) => start < b && a < end)) return { ok: false, error: 'sessions overlap' };
    const br = (rules.minBreakMinutes ?? 0) * MIN_MS;
    if (br > 0 && taken.some(([a, b]) => start < b + br && a < end + br)) {
      return { ok: false, error: 'sessions need a break' };
    }
    taken.push([start, end]);
    newMinutes += dur;

    const day = Math.floor(local / DAY_MS);
    const wk = weekStart(local);
    perDayMin.set(day, (perDayMin.get(day) ?? 0) + dur);
    perWeekMin.set(wk, (perWeekMin.get(wk) ?? 0) + dur);
    sessions.push({ exam_id: s.exam_id, topic: s.topic.trim(), starts_at: new Date(start).toISOString(), duration_minutes: dur });
  }

  for (const m of perDayMin.values()) {
    if (m > rules.maxDayMinutes) return { ok: false, error: 'exceeds daily limit' };
  }
  for (const m of perWeekMin.values()) {
    if (m > rules.weeklyHours * 60) return { ok: false, error: 'exceeds weekly hours' };
  }
  if (owedMinutes !== undefined && (newMinutes > owedMinutes || newMinutes < owedMinutes * MIN_OWED_RATIO)) {
    return { ok: false, error: 'total minutes outside owed range' };
  }
  return { ok: true, sessions };
}
