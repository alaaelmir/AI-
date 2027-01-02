// Pure validation for suggested assignment steps. No Deno/Node APIs.

export type Subtask = { title: string; due_date: string };
export type SubtaskResult = { ok: true; value: Subtask[] } | { ok: false; error: string };

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
  && new Date(v).toISOString().startsWith(v);

// Rejects the whole list on the first violation. Never repairs. dueLimit and today are YYYY-MM-DD.
export function validateSubtasks(raw: unknown, dueLimit: string, today: string): SubtaskResult {
  const steps = (raw as { steps?: unknown } | null)?.steps;
  if (!Array.isArray(steps) || steps.length < 2 || steps.length > 8) return { ok: false, error: 'step count' };
  const value: Subtask[] = [];
  const seen = new Set<string>();
  for (const s of steps as Record<string, unknown>[]) {
    const title = typeof s?.title === 'string' ? s.title.trim() : '';
    if (!title || title.length > 200) return { ok: false, error: 'bad title' };
    if (!isDate(s?.due_date) || s.due_date > dueLimit || s.due_date < today) return { ok: false, error: 'bad date' };
    if (seen.has(title.toLowerCase())) return { ok: false, error: 'duplicate step' };
    seen.add(title.toLowerCase());
    value.push({ title, due_date: s.due_date });
  }
  return { ok: true, value };
}
