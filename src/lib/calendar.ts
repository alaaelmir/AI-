// Month calendar helpers for the dashboard. Pure, local-time, no React.

export type CalendarEntry = {
  key: string;
  kind: 'exam' | 'assignment' | 'session' | 'task';
  title: string;
  detail: string;
  at: string; // ISO timestamp
  done: boolean;
};

// Local calendar day as "YYYY-MM-DD" (not UTC, so 23:59 deadlines stay on their day).
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

// 6 rows x 7 columns, weeks start Monday. Cells outside the month are null.
export function monthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < 42; i++) {
    const n = i - lead + 1;
    cells.push(n >= 1 && n <= days ? new Date(year, month, n) : null);
  }
  return cells;
}

// Entries grouped by local day, each day sorted by time.
export function groupByDay(entries: CalendarEntry[]): Map<string, CalendarEntry[]> {
  const byDay = new Map<string, CalendarEntry[]>();
  for (const e of entries) {
    const k = dayKey(new Date(e.at));
    const list = byDay.get(k);
    if (list) list.push(e);
    else byDay.set(k, [e]);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.at.localeCompare(b.at));
  return byDay;
}

// Shift (year, month) by delta months, wrapping the year.
export function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const d = new Date(year, month + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}
