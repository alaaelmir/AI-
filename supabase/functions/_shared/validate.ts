// Pure validation of an LLM-proposed study plan. No Deno/Node APIs, so it is
// testable with `node --test` and importable from the Edge Function.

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
};

export const MAX_SESSIONS = 60;
const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

// Monday 00:00 of the week containing t. Works on a timestamp already shifted to local time.
function weekStart(t: number): number {
  const day = new Date(t).getUTCDay(); // 0 = Sunday
  const sinceMonday = (day + 6) % 7;
  return Math.floor(t / DAY_MS) * DAY_MS - sinceMonday * DAY_MS;
}

export type Result = { ok: true; sessions: Session[] } | { ok: false; error: string };

// Rejects the whole plan on the first violation. Never repairs model output.
export function validatePlan(raw: unknown, exams: Exam[], rules: Rules, now: Date): Result {
  const list = (raw as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: 'sessions missing or empty' };
  if (list.length > MAX_SESSIONS) return { ok: false, error: 'too many sessions' };

  const dueById = new Map(exams.map((e) => [e.id, new Date(e.due_at).getTime()]));
  const perWeekMin = new Map<number, number>();
  const perDayMin = new Map<number, number>();
  const sessions: Session[] = [];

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
  return { ok: true, sessions };
}
