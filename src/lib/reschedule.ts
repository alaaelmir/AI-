// FR-2.6: a moved session must stay in the future, inside the student's waking
// hours, and end before the exam. Client-side check; RLS still scopes the row to its owner.
export type RescheduleRules = { dayStartHour: number; dayEndHour: number; examDueAt: string };

export type RescheduleResult = { ok: true; startsAt: string } | { ok: false; error: string };

// `local` is "YYYY-MM-DD HH:MM" on the student's own clock.
export function validateReschedule(
  local: string,
  durationMinutes: number,
  rules: RescheduleRules,
  now = new Date(),
): RescheduleResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return { ok: false, error: 'Use the format YYYY-MM-DD HH:MM.' };
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const date = new Date(y, mo - 1, d, h, mi);
  const real =
    date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d &&
    date.getHours() === h && date.getMinutes() === mi;
  if (!real) return { ok: false, error: 'That is not a real date and time.' };
  if (date.getTime() < now.getTime()) return { ok: false, error: 'Pick a time in the future.' };

  const startMin = h * 60 + mi;
  if (startMin < rules.dayStartHour * 60 || startMin + durationMinutes > rules.dayEndHour * 60) {
    return { ok: false, error: `Session must fit between ${rules.dayStartHour}:00 and ${rules.dayEndHour}:00.` };
  }
  if (date.getTime() + durationMinutes * 60_000 > Date.parse(rules.examDueAt)) {
    return { ok: false, error: 'Session must end before the exam.' };
  }
  return { ok: true, startsAt: date.toISOString() };
}
