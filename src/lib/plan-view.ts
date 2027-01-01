// What the Plan list shows: status, filters and day sections. Pure, local-time, no React.
import { dayKey } from './calendar.ts';
import { planDayTitle } from './plan.ts';

export type SessionStatus = 'done' | 'overdue' | 'today' | 'upcoming';
export type PlanFilter = { status: 'all' | 'todo' | 'done' | 'overdue'; courseId: string; examId: string };
export const DEFAULT_FILTER: PlanFilter = { status: 'todo', courseId: 'all', examId: 'all' };

type Row = { exam_id: string; starts_at: string; done: boolean; duration_minutes: number };
type CourseOf = ReadonlyMap<string, string>; // exam id -> course id

export function sessionStatus(s: Row, now = new Date()): SessionStatus {
  if (s.done) return 'done';
  const start = new Date(s.starts_at);
  if (start < now) return 'overdue';
  return dayKey(start) === dayKey(now) ? 'today' : 'upcoming';
}

// Calendar days between now and the session; UTC arithmetic so a clock change does not matter.
export function relativeDay(iso: string, now = new Date()): string {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const n = Math.round((day(new Date(iso)) - day(now)) / 86_400_000);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

function ofSubject<T extends Row>(sessions: T[], filter: PlanFilter, courseOf: CourseOf): T[] {
  return sessions.filter((s) =>
    (filter.courseId === 'all' || courseOf.get(s.exam_id) === filter.courseId)
    && (filter.examId === 'all' || s.exam_id === filter.examId));
}

function hasStatus(s: Row, status: PlanFilter['status'], now: Date): boolean {
  if (status === 'all') return true;
  if (status === 'todo') return !s.done;
  return sessionStatus(s, now) === status;
}

export function filterSessions<T extends Row>(sessions: T[], filter: PlanFilter, courseOf: CourseOf, now = new Date()): T[] {
  return ofSubject(sessions, filter, courseOf).filter((s) => hasStatus(s, filter.status, now));
}

export type PlanDay<T> = {
  key: string;
  title: string;
  isToday: boolean;
  finished: boolean; // collapsible: every session of the day is done
  total: number; // sessions of the day for the chosen course or exam
  data: T[]; // the rows to show; empty while a finished day is collapsed
  hours: number; // study time of the rows shown, or of the whole day when it is finished
};

// Total study time in hours, to one decimal.
export function studyHours(sessions: { duration_minutes: number }[]): number {
  return Math.round(sessions.reduce((sum, s) => sum + s.duration_minutes, 0) / 6) / 10;
}

// One section per local day. sessions must be sorted by start. Under All and To do a finished
// day stays as a collapsed line; Done and Overdue list only the matching rows.
export function planDays<T extends Row>(
  sessions: T[], filter: PlanFilter, courseOf: CourseOf, now: Date, opened: ReadonlySet<string>,
): PlanDay<T>[] {
  const byDay = new Map<string, T[]>();
  for (const s of ofSubject(sessions, filter, courseOf)) {
    const key = dayKey(new Date(s.starts_at));
    const list = byDay.get(key);
    if (list) list.push(s);
    else byDay.set(key, [s]);
  }
  const days: PlanDay<T>[] = [];
  for (const [key, all] of byDay) {
    const finished = (filter.status === 'all' || filter.status === 'todo') && all.every((s) => s.done);
    const data = finished
      ? (opened.has(key) ? all : [])
      : all.filter((s) => hasStatus(s, filter.status, now));
    if (!finished && data.length === 0) continue;
    days.push({
      key, title: planDayTitle(all[0].starts_at), isToday: key === dayKey(now), finished, total: all.length, data,
      hours: studyHours(finished ? all : data),
    });
  }
  return days;
}

// The seven days, Monday first, of the week `offset` weeks from now. Every day is listed, also
// a free one, and filters apply as in the list.
export function planWeek<T extends Row>(
  sessions: T[], filter: PlanFilter, courseOf: CourseOf, now: Date, offset = 0,
): PlanDay<T>[] {
  const shown = filterSessions(sessions, filter, courseOf, now);
  const monday = now.getDate() - ((now.getDay() + 6) % 7) + offset * 7;
  return Array.from({ length: 7 }, (_, i) => {
    // Built from calendar fields, so a clock change does not shift a day.
    const date = new Date(now.getFullYear(), now.getMonth(), monday + i, 12);
    const key = dayKey(date);
    const data = shown.filter((s) => dayKey(new Date(s.starts_at)) === key);
    return {
      key, title: planDayTitle(date.toISOString()), isToday: key === dayKey(now), finished: false,
      total: data.length, data, hours: studyHours(data),
    };
  });
}
