// Pure validation for the lecture chat (ADR 0012). No Deno/Node APIs (see validate-doc.ts).

export const MAX_QUESTION_CHARS = 500;
export const MAX_MESSAGES_PER_DAY = 10;

export type Turn = { question: string; answer: string };
export type ChatReply = { covered: boolean; answer: string; pages: number[] };

// The earlier exchanges come from the client: untrusted, so only two and only so long. Null if malformed.
export function parseHistory(raw: unknown): Turn[] | null {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) return null;
  const turns = raw.slice(-2) as Record<string, unknown>[];
  if (!turns.every((t) => typeof t?.question === 'string' && typeof t?.answer === 'string')) return null;
  return turns.map((t) => ({
    question: (t.question as string).slice(0, MAX_QUESTION_CHARS),
    answer: (t.answer as string).slice(0, 500),
  }));
}

// Null if the model output is not usable. A citation of a page it was not given rejects the reply.
// An answer may cite no page only when the summary was sent too, as it can come from there.
export function validateChat(raw: unknown, sentPages: number[], hasSummary = false): ChatReply | null {
  const r = raw as { covered?: unknown; answer?: unknown; pages?: unknown } | null;
  if (typeof r?.covered !== 'boolean') return null;
  // Whatever it wrote then did not come from the lecture.
  if (!r.covered) return { covered: false, answer: '', pages: [] };
  const answer = typeof r.answer === 'string' ? r.answer.trim() : '';
  if (!answer || answer.length > 1500) return null;
  if (!Array.isArray(r.pages) || (r.pages.length === 0 && !hasSummary) || !r.pages.every((p) => sentPages.includes(p as number))) return null;
  return { covered: true, answer, pages: [...new Set(r.pages as number[])].sort((a, b) => a - b) };
}
