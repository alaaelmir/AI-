import type { Item, StudySession } from './types';

const DAY_MS = 86_400_000;
const HORIZON_DAYS = 14;
const HOURS_PER_DAY = 3; // the study plan's daily cap
const MAX_ENTRIES = 5;
const MIN_OVERDUE = 2;

export type TodayEntry =
  | { kind: 'session'; id: string; title: string; reason: string; examId: string; startsAt: string }
  | { kind: Item['type']; id: string; title: string; reason: string; courseId: string };

// Calendar days between the local dates; rounding absorbs the 23 and 25 hour days.
function daysBetween(from: Date, to: Date): number {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(to) - day(from)) / DAY_MS);
}

const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

// What to do first: today's unfinished sessions, then overdue items, then the most urgent
// exams and assignments of the next two weeks. Rules only.
export function studyToday(items: Item[], sessions: StudySession[], now = new Date()): TodayEntry[] {
  const open = new Map(items.filter((i) => !i.done).map((i) => [i.id, i]));
  const pending = sessions.filter((s) => !s.done && open.has(s.exam_id));

  const today: TodayEntry[] = pending
    .filter((s) => daysBetween(now, new Date(s.starts_at)) === 0)
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .map((s) => ({
      kind: 'session', id: s.id, title: s.topic, examId: s.exam_id, startsAt: s.starts_at,
      reason: `Study session today · ${s.duration_minutes} min`,
    }));

  // Assignments carry their own estimate; for an exam it is the study still planned.
  const hoursLeft = (i: Item) => i.type === 'assignment'
    ? Math.max(0, (i.est_hours ?? 0) - i.hours_logged)
    : pending.filter((s) => s.exam_id === i.id).reduce((sum, s) => sum + s.duration_minutes, 0) / 60;

  const entry = (i: Item, when: string): TodayEntry => {
    const hours = Math.round(hoursLeft(i) * 10) / 10;
    const parts = [when];
    if (i.weight) parts.push(`worth ${i.weight}%`);
    if (hours > 0) parts.push(`${hours} h ${i.type === 'exam' ? 'of study ' : ''}left`);
    return { kind: i.type, id: i.id, title: i.title, courseId: i.course_id, reason: parts.join(' · ') };
  };

  // Heaviest first; among equals the most recently missed, which is the likeliest to be recoverable.
  const overdue = [...open.values()]
    .filter((i) => Date.parse(i.due_at) < now.getTime())
    .sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0) || b.due_at.localeCompare(a.due_at))
    .map((i) => {
      const late = daysBetween(new Date(i.due_at), now);
      return entry(i, late === 0 ? 'Overdue since earlier today' : `Overdue by ${plural(late)}`);
    });

  // The less slack (days left minus the days the remaining work needs) the more urgent;
  // weight raises the urgency by up to double.
  const urgency = (i: Item) => (1 + (i.weight ?? 0) / 100)
    / Math.max(0.5, daysBetween(now, new Date(i.due_at)) - hoursLeft(i) / HOURS_PER_DAY);

  const upcoming = [...open.values()]
    .filter((i) => Date.parse(i.due_at) >= now.getTime() && daysBetween(now, new Date(i.due_at)) <= HORIZON_DAYS)
    .sort((a, b) => urgency(b) - urgency(a) || a.due_at.localeCompare(b.due_at))
    .map((i) => {
      const left = daysBetween(now, new Date(i.due_at));
      const head = i.type === 'exam' ? 'Exam' : 'Due';
      return entry(i, `${head} ${left === 0 ? 'today' : left === 1 ? 'tomorrow' : `in ${plural(left)}`}`);
    });

  // A pile of old overdue work must not hide the exam next week: overdue gets two places, plus
  // whatever today and the coming work leave free.
  const late = overdue.slice(0, Math.max(MIN_OVERDUE, MAX_ENTRIES - today.length - upcoming.length));

  return [...today, ...late, ...upcoming].slice(0, MAX_ENTRIES);
}
