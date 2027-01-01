// Pure validation for suggested group tasks (ADR 0014). No Deno/Node APIs (see validate-doc.ts).

export type SuggestedTask = { description: string; due_date: string; member: number };
export type TaskRules = { from: string; to: string; members: number }; // dates as YYYY-MM-DD

const isDate = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))
  && new Date(v).toISOString().startsWith(v);

// Null if any task is unusable. Never repairs model output.
export function validateTasks(raw: unknown, rules: TaskRules): SuggestedTask[] | null {
  const tasks = (raw as { tasks?: unknown } | null)?.tasks;
  if (!Array.isArray(tasks) || tasks.length < 2 || tasks.length > 10) return null;
  const out: SuggestedTask[] = [];
  for (const t of tasks as Record<string, unknown>[]) {
    const description = typeof t?.description === 'string' ? t.description.trim() : '';
    const member = t?.member;
    if (!description || description.length > 200) return null;
    if (!isDate(t.due_date) || t.due_date < rules.from || t.due_date > rules.to) return null;
    if (!Number.isInteger(member) || (member as number) < 1 || (member as number) > rules.members) return null;
    out.push({ description, due_date: t.due_date, member: member as number });
  }
  return out;
}
