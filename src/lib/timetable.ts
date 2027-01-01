// #120: busy times as the app shows them. The server enforces them (_shared/busy.ts);
// this marks sessions that were already there when a busy time was added.

// weekday 0 is Monday; minutes are counted from local midnight.
export type BusyTime = { id: string; label: string; weekday: number; start_minute: number; end_minute: number };

export const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// "H:MM" or "HH:MM" to minutes; 24:00 is allowed as an end. null if not a time.
export function parseClock(input: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const [h, min] = [Number(m[1]), Number(m[2])];
  const total = h * 60 + min;
  return min < 60 && total <= 1440 ? total : null;
}

export function formatClock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function clashingBlock(startsAt: string, durationMinutes: number, blocks: BusyTime[]): BusyTime | undefined {
  const start = new Date(startsAt);
  const weekday = (start.getDay() + 6) % 7;
  const from = start.getHours() * 60 + start.getMinutes();
  return blocks.find((b) => b.weekday === weekday && from < b.end_minute && b.start_minute < from + durationMinutes);
}
