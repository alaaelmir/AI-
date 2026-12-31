// #116: streak, weekly XP and badges, worked out from the points the database recorded.
// Days and weeks are local; weeks start on Monday.

export type XpEvent = { kind: 'session' | 'item' | 'task' | 'quiz'; points: number; created_at: string };

export const DEFAULT_WEEKLY_GOAL = 100;
export const MIN_WEEKLY_GOAL = 10;
export const MAX_WEEKLY_GOAL = 1000;

// Calendar days since 1970 for the local date, so daylight saving cannot break a streak.
function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

function activeDays(events: XpEvent[]): number[] {
  return [...new Set(events.map((e) => dayNumber(new Date(e.created_at))))].sort((a, b) => a - b);
}

export function totalXp(events: XpEvent[]): number {
  return events.reduce((sum, e) => sum + e.points, 0);
}

export function weekXp(events: XpEvent[], now = new Date()): number {
  const monday = dayNumber(now) - ((now.getDay() + 6) % 7);
  return totalXp(events.filter((e) => dayNumber(new Date(e.created_at)) >= monday));
}

// Days in a row with points, up to today. A day not yet used does not end the streak.
export function currentStreak(events: XpEvent[], now = new Date()): number {
  const days = new Set(activeDays(events));
  let day = dayNumber(now);
  if (!days.has(day)) day -= 1;
  let streak = 0;
  while (days.has(day - streak)) streak += 1;
  return streak;
}

export function longestStreak(events: XpEvent[]): number {
  let best = 0;
  let run = 0;
  let previous = NaN;
  for (const day of activeDays(events)) {
    run = day === previous + 1 ? run + 1 : 1;
    previous = day;
    best = Math.max(best, run);
  }
  return best;
}

export function badges(events: XpEvent[]): string[] {
  const count = (kind: XpEvent['kind']) => events.filter((e) => e.kind === kind).length;
  const best = longestStreak(events);
  const rules: [string, boolean][] = [
    ['First session', count('session') >= 1],
    ['3-day streak', best >= 3],
    ['7-day streak', best >= 7],
    ['5 quizzes', count('quiz') >= 5],
    ['10 deadlines done', count('item') >= 10],
    ['500 XP', totalXp(events) >= 500],
  ];
  return rules.filter(([, earned]) => earned).map(([name]) => name);
}
