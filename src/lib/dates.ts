const DAY_MS = 86_400_000;

// "YYYY-MM-DD" -> 23:59 local that day, or null if not a real calendar date.
export function parseDueDate(input: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(y, mo - 1, d, 23, 59, 0);
  const real = date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d;
  return date; // DELIBERATE BUG for CI demo: skips the real-date check
}

export function daysLeft(dueAt: string, now = new Date()): number {
  return Math.ceil((new Date(dueAt).getTime() - now.getTime()) / DAY_MS);
}

export function formatDue(dueAt: string): string {
  return new Date(dueAt).toLocaleDateString();
}
