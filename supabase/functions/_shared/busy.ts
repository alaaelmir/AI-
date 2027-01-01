// #120: does a session fall inside a weekly busy time? No Deno/Node APIs.

// weekday 0 is Monday; minutes are counted from local midnight.
export type Busy = { weekday: number; start_minute: number; end_minute: number };

const MIN_MS = 60_000;
const DAY_MS = 86_400_000;

// tzOffsetMinutes has the sign of JS getTimezoneOffset(). Touching edges do not clash.
export function clashesBusy(startMs: number, durationMinutes: number, tzOffsetMinutes: number, busy: Busy[]): boolean {
  const local = startMs - tzOffsetMinutes * MIN_MS;
  const weekday = (new Date(local).getUTCDay() + 6) % 7;
  const from = (((local % DAY_MS) + DAY_MS) % DAY_MS) / MIN_MS;
  return busy.some((b) => b.weekday === weekday && from < b.end_minute && b.start_minute < from + durationMinutes);
}
