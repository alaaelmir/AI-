// Pure validation for the lecture-PDF flow. No Deno/Node APIs, so it is testable
// with `node --test` and importable from the Edge Function.

// FR-3.2. No page limit: only the file size, which the MAX_UPLOAD_MB secret can change. The
// lectures bucket refuses anything over 50 MB (migration 0039).
export const DEFAULT_MAX_UPLOAD_MB = 25;
export const FILE_TYPES = ['pdf', 'docx', 'doc', 'pptx', 'ppt', 'txt', 'md'];
export const MAX_JOBS_PER_DAY = 20; // FR-3.12
export const MIN_TEXT_CHARS = 200; // below this the PDF is treated as scanned (FR-3.6)
export const MAX_PROMPT_CHARS = 18_000; // keeps one request under Groq's 8,000 tokens per minute (#89)
export const QUESTION_COUNT = 5; // FR-3.5
// A run that has not finished by now is considered dead (NFR-8): the function
// has a hard wall-clock limit, so a longer-lived PROCESSING row means it was killed.
export const STALE_AFTER_MS = 5 * 60_000;

// Quizzes saved before #93 have no topic; new ones must.
export type QuizQuestion = { question: string; options: string[]; correct_index: number; topic: string };
export const MAX_TOPIC_CHARS = 60;
export type DocumentResult = { summary: string; quiz: QuizQuestion[] };

export type DocResult = { ok: true; value: DocumentResult } | { ok: false; error: string };

const MIN_SHARE = 200; // below this a piece of a page says too little
const PASSAGE_CHARS = 600;

// At most `count` of the items, evenly spaced, always with the first and the last.
export function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  if (count < 2) return items.slice(0, count);
  return Array.from({ length: count }, (_, i) => items[Math.round((i * (items.length - 1)) / (count - 1))]);
}

// Joins the pages into at most maxChars characters. A lecture that is too long keeps the start
// of every page, so the end is not lost; what short pages leave unused goes to the longer ones.
// With so many pages that each would give only a few words, whole passages are taken from pages
// spread across the lecture instead.
export function fitPages(pages: string[], maxChars: number): string {
  let texts = pages.map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const passages = Math.floor(maxChars / PASSAGE_CHARS);
  const total = texts.reduce((n, t) => n + t.length, 0);
  if (passages >= 2 && total > maxChars && maxChars / texts.length < MIN_SHARE) texts = spread(texts, passages);
  let left = maxChars - Math.max(texts.length - 1, 0); // the spaces between pages
  const take = texts.map(() => 0);
  const shortestFirst = texts.map((_, i) => i).sort((a, b) => texts[a].length - texts[b].length);
  shortestFirst.forEach((i, done) => {
    take[i] = Math.min(texts[i].length, Math.floor(left / (texts.length - done)));
    left -= take[i];
  });
  // A cut can land inside an emoji or math symbol; drop the broken half.
  return texts.map((t, i) => t.slice(0, take[i]).replace(/[\uD800-\uDBFF]$/, '')).join(' ');
}

// Rejects the whole result on the first violation. Never repairs model output (FR-3.8).
export function validateDocumentResult(raw: unknown): DocResult {
  const r = raw as { summary?: unknown; quiz?: unknown } | null;
  if (typeof r?.summary !== 'string') return { ok: false, error: 'summary missing' };
  const summary = r.summary.trim();
  if (summary.length < 50 || summary.length > 6000) return { ok: false, error: 'summary length' };

  if (!Array.isArray(r.quiz) || r.quiz.length !== QUESTION_COUNT) return { ok: false, error: 'quiz size' };
  const quiz: QuizQuestion[] = [];
  for (const q of r.quiz as Record<string, unknown>[]) {
    if (typeof q?.question !== 'string' || q.question.trim() === '' || q.question.length > 500) {
      return { ok: false, error: 'bad question' };
    }
    const opts = q.options;
    if (!Array.isArray(opts) || opts.length !== 4 || !opts.every((o) => typeof o === 'string' && o.trim() !== '' && o.length <= 300)) {
      return { ok: false, error: 'bad options' };
    }
    const options = (opts as string[]).map((o) => o.trim());
    if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return { ok: false, error: 'duplicate options' };
    const c = q.correct_index;
    if (typeof c !== 'number' || !Number.isInteger(c) || c < 0 || c > 3) return { ok: false, error: 'bad correct_index' };
    const topic = typeof q.topic === 'string' ? q.topic.trim() : '';
    if (!topic || topic.length > MAX_TOPIC_CHARS) return { ok: false, error: 'bad topic' };
    quiz.push({ question: q.question.trim(), options, correct_index: c, topic });
  }
  return { ok: true, value: { summary, quiz } };
}

export type Status = 'PROCESSING' | 'READY' | 'FAILED';

// READY is never reprocessed; FAILED can be retried. PROCESSING can be claimed when no run
// has started yet (fresh upload) or the last run is stale (killed before finishing).
export function canProcess(status: Status, claimedAt: string | null, now: Date): boolean {
  if (status === 'FAILED') return true;
  if (status !== 'PROCESSING') return false;
  return claimedAt === null || now.getTime() - Date.parse(claimedAt) > STALE_AFTER_MS;
}

// Removes <lecture> / </lecture> in any case or spacing, repeating until stable so that
// "</lec</lecture>ture>" cannot rebuild a tag after one pass.
export function stripLectureTags(text: string): string {
  const tag = /<\s*\/?\s*lecture\s*>/gi;
  let out = text;
  for (let prev = ''; prev !== out; ) {
    prev = out;
    out = out.replace(tag, '');
  }
  return out;
}
