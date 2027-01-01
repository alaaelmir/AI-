// #119: performance numbers for the dashboard. Pure functions, so they are unit tested.

export type WeekHours = { start: string; label: string; hours: number };
export type QuizScore = { id: string; title: string; percent: number };
export type CourseProgress = { id: string; name: string; done: number; total: number; percent: number };

function startOfLocalWeek(d: Date): Date {
  const sinceMonday = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - sinceMonday);
}

function weekKey(d: Date): string {
  const start = startOfLocalWeek(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
}

function roundHours(minutes: number): number {
  return Math.round(minutes / 6) / 10;
}

// Done plan sessions and completed focus timers, grouped by the local Monday week.
// Planned but unfinished sessions are left out: they are not study that happened.
export function weeklyStudyHours(
  sessions: { starts_at: string; duration_minutes: number; done: boolean }[],
  logs: { started_at: string; focus_minutes: number; completed: boolean }[],
  now = new Date(),
  weeks = 6,
): WeekHours[] {
  const minutes = new Map<string, number>();
  const add = (iso: string, amount: number) => {
    const key = weekKey(new Date(iso));
    minutes.set(key, (minutes.get(key) ?? 0) + amount);
  };
  for (const s of sessions) if (s.done) add(s.starts_at, s.duration_minutes);
  for (const log of logs) if (log.completed) add(log.started_at, log.focus_minutes);

  const thisWeek = startOfLocalWeek(now);
  const rows: WeekHours[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(thisWeek.getFullYear(), thisWeek.getMonth(), thisWeek.getDate() - i * 7);
    const key = weekKey(start);
    rows.push({
      start: key,
      label: start.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
      hours: roundHours(minutes.get(key) ?? 0),
    });
  }
  return rows;
}

// Only the latest attempt of each lecture counts.
export function latestQuizScores(
  docs: { id: string; title: string }[],
  attempts: { document_id: string; score: number; total: number; created_at: string }[],
): { average: number | null; rows: QuizScore[] } {
  const latest = new Map<string, { score: number; total: number; created_at: string }>();
  for (const a of attempts) {
    if (a.total <= 0) continue;
    const seen = latest.get(a.document_id);
    if (!seen || Date.parse(a.created_at) > Date.parse(seen.created_at)) latest.set(a.document_id, a);
  }
  const rows = docs.flatMap((doc) => {
    const a = latest.get(doc.id);
    if (!a) return [];
    return [{ id: doc.id, title: doc.title, percent: Math.round(a.score / a.total * 100) }];
  });
  if (rows.length === 0) return { average: null, rows };
  const average = Math.round(rows.reduce((n, r) => n + r.percent, 0) / rows.length);
  return { average, rows };
}

export function courseProgress(
  courses: { id: string; name: string; archived: boolean }[],
  items: { course_id: string; done: boolean }[],
): CourseProgress[] {
  return courses.filter((c) => !c.archived).map((course) => {
    const mine = items.filter((i) => i.course_id === course.id);
    const done = mine.filter((i) => i.done).length;
    return {
      id: course.id,
      name: course.name,
      done,
      total: mine.length,
      percent: mine.length === 0 ? 0 : Math.round(done / mine.length * 100),
    };
  });
}
