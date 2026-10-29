// Pure validation of an LLM-proposed study plan. No Deno/Node APIs, so it is
// testable with `node --test` and importable from the Edge Function.

export type Exam = { id: string; due_at: string };

export type Session = {
  exam_id: string;
  topic: string;
  starts_at: string;
  duration_minutes: number;
};

export const MAX_SESSIONS = 60;
const HOUR_MS = 3_600_000;

// Monday 00:00 UTC of the week containing t.
function weekStart(t: number): number {
  const day = new Date(t).getUTCDay(); // 0 = Sunday
  const sinceMonday = (day + 6) % 7;
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - sinceMonday * 86_400_000;
}

export type Result = { ok: true; sessions: Session[] } | { ok: false; error: string };

// Rejects the whole plan on the first violation. Never repairs model output.
export function validatePlan(
  raw: unknown,
  exams: Exam[],
  weeklyHours: number,
  now: Date,
): Result {
  const list = (raw as { sessions?: unknown } | null)?.sessions;
  if (!Array.isArray(list) || list.length === 0) return { ok: false, error: 'sessions missing or empty' };
  if (list.length > MAX_SESSIONS) return { ok: false, error: 'too many sessions' };

  const dueById = new Map(exams.map((e) => [e.id, new Date(e.due_at).getTime()]));
  const perWeekMs = new Map<number, number>();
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
    const end = start + dur * 60_000;
    if (end > dueById.get(s.exam_id)!) return { ok: false, error: 'session ends after exam date' };

    const wk = weekStart(start);
    perWeekMs.set(wk, (perWeekMs.get(wk) ?? 0) + dur * 60_000);
    sessions.push({ exam_id: s.exam_id, topic: s.topic.trim(), starts_at: new Date(start).toISOString(), duration_minutes: dur });
  }

  for (const ms of perWeekMs.values()) {
    if (ms > weeklyHours * HOUR_MS) return { ok: false, error: 'exceeds weekly hours' };
  }
  return { ok: true, sessions };
}
