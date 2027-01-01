// Generate replaces unfinished sessions for the chosen exams (FR-2.11).
// The Plan screen asks first and names how many sessions that is (issue #61).

export function sessionsToReplace<T extends { exam_id: string; done: boolean }>(
  sessions: T[],
  examIds: string[],
): T[] {
  const chosen = new Set(examIds);
  return sessions.filter((s) => chosen.has(s.exam_id) && !s.done);
}

export function replaceConfirmText(count: number): string {
  const noun = count === 1 ? 'session' : 'sessions';
  return `Generate will replace ${count} unfinished ${noun} for the selected exams, including any you rescheduled. Finished sessions stay.`;
}

// Same label the Plan list uses for a local calendar day (FR-2.5).
export function planDayTitle(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    weekday: 'long', month: 'short', day: 'numeric',
  });
}

// Earliest unfinished session, including one that is already overdue (#98).
export function nextUnfinishedSession<T extends { done: boolean; starts_at: string }>(sessions: T[]): T | null {
  let next: T | null = null;
  for (const session of sessions) {
    if (session.done) continue;
    if (!next || Date.parse(session.starts_at) < Date.parse(next.starts_at)) next = session;
  }
  return next;
}

export function todaySectionIndex(dayTitles: string[], todayTitle: string): number {
  return dayTitles.indexOf(todayTitle);
}

// Done count for the Plan progress bar. Zero sessions stays 0%, never divides by zero (#101).
export function planProgress(sessions: { done: boolean }[]): { done: number; total: number; pct: number } {
  const total = sessions.length;
  const done = sessions.filter((s) => s.done).length;
  return { done, total, pct: total === 0 ? 0 : Math.round((done / total) * 100) };
}

export function isOverdueSession(session: { done: boolean; starts_at: string }, now = Date.now()): boolean {
  return !session.done && Date.parse(session.starts_at) < now;
}
