// #114: what the copilot is told about the student, and what it may answer. No Deno/Node APIs.

export const MAX_COPILOT_QUESTIONS_PER_DAY = 10;

export type CopilotData = {
  courses: { id: string; code: string; name: string; archived?: boolean }[];
  items: { id: string; course_id: string; type: string; title: string; due_at: string; done: boolean }[];
  sessions: { exam_id: string; topic: string; starts_at: string; duration_minutes: number; done: boolean }[];
  documents: { id: string; course_id: string; title: string }[];
  attempts: { document_id: string; score: number; total: number; created_at: string }[];
};

export type Reply = { answer: string; refs: string[] };

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Short keys let the reply say what it relied on. Only open work of live courses is listed, and
// the lists are capped because the token quota is shared.
export function buildContext(data: CopilotData, now: Date, tzOffsetMinutes: number) {
  const local = (ms: number) => new Date(ms - tzOffsetMinutes * 60_000);
  const stamp = (iso: string) => local(Date.parse(iso)).toISOString().slice(0, 16).replace('T', ' ');
  const day = (ms: number) => Math.floor(local(ms).getTime() / DAY_MS);
  const short = (s: string) => JSON.stringify(s.slice(0, 80));

  const code = new Map(data.courses.filter((c) => !c.archived).map((c) => [c.id, c.code]));
  const live = data.items.filter((i) => code.has(i.course_id));
  const itemOf = new Map(live.map((i) => [i.id, i]));
  const refs = new Map<string, string>();
  const lines: string[] = [];
  const add = (prefix: string, index: number, label: string, line: string) => {
    refs.set(`${prefix}${index + 1}`, label);
    lines.push(`${prefix}${index + 1} ${line}`);
  };

  live.filter((i) => !i.done).sort((a, b) => a.due_at.localeCompare(b.due_at)).slice(0, 20).forEach((i, n) => {
    const left = day(Date.parse(i.due_at)) - day(now.getTime());
    const when = Date.parse(i.due_at) < now.getTime() ? 'overdue' : left === 0 ? 'today' : `in ${left} days`;
    add('D', n, i.title, `${i.type} ${short(i.title)} (${code.get(i.course_id)}) due ${stamp(i.due_at)}, ${when}`);
  });

  data.sessions
    .filter((s) => !s.done && itemOf.has(s.exam_id))
    .filter((s) => Math.abs(Date.parse(s.starts_at) - now.getTime() - 3.5 * DAY_MS) <= 10.5 * DAY_MS) // -7 to +14 days
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 20)
    .forEach((s, n) => add('S', n, s.topic,
      `${short(s.topic)} for ${short(itemOf.get(s.exam_id)!.title)} ${stamp(s.starts_at)}, ${s.duration_minutes} min${Date.parse(s.starts_at) < now.getTime() ? ', missed' : ''}`));

  const latest = new Map<string, CopilotData['attempts'][number]>();
  for (const a of [...data.attempts].sort((x, y) => x.created_at.localeCompare(y.created_at))) latest.set(a.document_id, a);
  data.documents.filter((d) => code.has(d.course_id) && latest.has(d.id)).slice(0, 10).forEach((d, n) => {
    const a = latest.get(d.id)!;
    add('Q', n, d.title, `lecture ${short(d.title)} (${code.get(d.course_id)}): ${a.score}/${a.total} on the last quiz`);
  });

  const today = local(now.getTime());
  const text = [
    `Now: ${WEEKDAYS[today.getUTCDay()]} ${today.toISOString().slice(0, 16).replace('T', ' ')} (student's local time)`,
    `Courses: ${data.courses.filter((c) => code.has(c.id)).slice(0, 12).map((c) => `${c.code} ${short(c.name)}`).join(', ') || 'none'}`,
    ...lines,
  ].join('\n');
  return { text, refs };
}

// Null if the model output is not usable. Citing something it was not given rejects the reply.
export function validateCopilot(raw: unknown, refs: Map<string, string>): Reply | null {
  const r = raw as { answer?: unknown; refs?: unknown } | null;
  const answer = typeof r?.answer === 'string' ? r.answer.trim() : '';
  if (!answer || answer.length > 1500 || !Array.isArray(r!.refs) || r!.refs.length > 8) return null;
  if (!r!.refs.every((k) => typeof k === 'string' && refs.has(k))) return null;
  return { answer, refs: [...new Set(r!.refs as string[])].map((k) => refs.get(k)!) };
}
