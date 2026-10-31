import type { Item, StudySession } from './types';

const DAY_MS = 86_400_000;

export type Dashboard = {
  dueSoon: Item[];
  overdue: Item[];
  today: StudySession[];
  weekSessionHours: number;
  remainingAssignmentHours: number;
  doneCount: number;
  openCount: number;
};

function startOfLocalDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// Monday 00:00 local of the week containing d.
function startOfLocalWeek(d: Date): number {
  const sinceMonday = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday).getTime();
}

export function buildDashboard(items: Item[], sessions: StudySession[], now = new Date()): Dashboard {
  const t = now.getTime();
  const open = items.filter((i) => !i.done);
  const byDue = (a: Item, b: Item) => a.due_at.localeCompare(b.due_at);

  const overdue = open.filter((i) => Date.parse(i.due_at) < t).sort(byDue);
  const dueSoon = open
    .filter((i) => {
      const due = Date.parse(i.due_at);
      return due >= t && due <= t + 7 * DAY_MS;
    })
    .sort(byDue);

  const dayStart = startOfLocalDay(now);
  const today = sessions
    .filter((s) => {
      const st = Date.parse(s.starts_at);
      return st >= dayStart && st < dayStart + DAY_MS;
    })
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const weekStart = startOfLocalWeek(now);
  const weekMin = sessions
    .filter((s) => {
      const st = Date.parse(s.starts_at);
      return st >= weekStart && st < weekStart + 7 * DAY_MS;
    })
    .reduce((sum, s) => sum + s.duration_minutes, 0);

  // Remaining effort never goes negative if the student over-logs hours.
  const remaining = open
    .filter((i) => i.type === 'assignment')
    .reduce((sum, i) => sum + Math.max(0, (i.est_hours ?? 0) - i.hours_logged), 0);

  return {
    dueSoon,
    overdue,
    today,
    weekSessionHours: weekMin / 60,
    remainingAssignmentHours: remaining,
    doneCount: items.length - open.length,
    openCount: open.length,
  };
}
