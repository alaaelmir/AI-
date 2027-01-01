// Pure server-side check for moving one study session (FR-2.6). No Deno/Node APIs, so it is
// testable with `node --test` and importable from the Edge Function.
import { clashesBusy, type Busy } from './busy.ts';
import { weekStart } from './validate.ts';

export type Slot = { starts_at: string; duration_minutes: number };

export type RescheduleInput = {
  startsAt: string;
  durationMinutes: number;
  examDueAt: string;
  // Every other session of the same student (finished ones too: they used the time).
  others: Slot[];
  // Same sign as JS getTimezoneOffset(): minutes to ADD to local time to get UTC.
  tzOffsetMinutes: number;
  dayStartHour: number;
  dayEndHour: number;
  maxDayMinutes: number;
  // The student's weekly study limit (Mon-Sun, local). Omitted by older clients: not checked.
  weeklyMinutes?: number;
  busy?: Busy[];
  // Emergency study (#110): minutes that must stay free between sessions.
  minBreakMinutes?: number;
};

export type RescheduleResult = { ok: true; startsAt: string } | { ok: false; error: string };

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

export function validateReschedule(i: RescheduleInput, now: Date): RescheduleResult {
  const start = Date.parse(i.startsAt);
  if (Number.isNaN(start)) return { ok: false, error: 'Invalid start time.' };
  const end = start + i.durationMinutes * MIN_MS;
  if (start < now.getTime()) return { ok: false, error: 'Pick a time in the future.' };
  if (end > Date.parse(i.examDueAt)) return { ok: false, error: 'Session must end before the exam.' };

  // Shift to the student's local clock so hours and days mean what they expect.
  const local = start - i.tzOffsetMinutes * MIN_MS;
  const startMin = (((local % DAY_MS) + DAY_MS) % DAY_MS) / MIN_MS;
  if (startMin < i.dayStartHour * 60 || startMin + i.durationMinutes > i.dayEndHour * 60) {
    return { ok: false, error: `Session must fit between ${i.dayStartHour}:00 and ${i.dayEndHour}:00.` };
  }

  if (clashesBusy(start, i.durationMinutes, i.tzOffsetMinutes, i.busy ?? [])) {
    return { ok: false, error: 'That is during a busy time.' };
  }

  const day = Math.floor(local / DAY_MS);
  const week = weekStart(local);
  let dayMinutes = i.durationMinutes;
  let weekMinutes = i.durationMinutes;
  for (const o of i.others) {
    const oStart = Date.parse(o.starts_at);
    const oEnd = oStart + o.duration_minutes * MIN_MS;
    if (start < oEnd && oStart < end) return { ok: false, error: 'This overlaps another study session.' };
    const br = (i.minBreakMinutes ?? 0) * MIN_MS;
    if (br > 0 && start < oEnd + br && oStart < end + br) {
      return { ok: false, error: `Leave at least ${i.minBreakMinutes} minutes between sessions.` };
    }
    const oLocal = oStart - i.tzOffsetMinutes * MIN_MS;
    if (Math.floor(oLocal / DAY_MS) === day) dayMinutes += o.duration_minutes;
    if (weekStart(oLocal) === week) weekMinutes += o.duration_minutes;
  }
  if (dayMinutes > i.maxDayMinutes) {
    return { ok: false, error: `That day would exceed ${i.maxDayMinutes / 60} hours of study.` };
  }
  if (i.weeklyMinutes !== undefined && weekMinutes > i.weeklyMinutes) {
    return { ok: false, error: `That week would exceed ${i.weeklyMinutes / 60} hours of study.` };
  }
  return { ok: true, startsAt: new Date(start).toISOString() };
}
