// #92: pure validation for deadlines proposed from a syllabus (ADR 0020). No Deno/Node APIs.
// The model only says which lines are exams or assignments. The date and weight are read from
// the quoted line by this code, so the model cannot guess them.

export type Proposed = {
  type: 'exam' | 'assignment';
  title: string;
  quote: string;
  date: string | null; // YYYY-MM-DD, null when the line does not state it in full
  weight: number | null;
};

export const MAX_ITEMS = 30;
const MAX_TITLE_CHARS = 150;
const MAX_QUOTE_CHARS = 300;

// English and French, full or shortened.
const MONTHS: Record<string, number> = {};
[
  'january jan janvier janv', 'february feb février fevrier févr fevr', 'march mar mars',
  'april apr avril avr', 'may mai', 'june jun juin', 'july jul juillet juil', 'august aug août aout',
  'september sept sep septembre', 'october oct octobre', 'november nov novembre',
  'december dec décembre decembre déc',
].forEach((names, i) => names.split(' ').forEach((n) => { MONTHS[n] = i + 1; }));
// Longest first, so "mars" is not read as "mar".
const MONTH = `(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')})\\.?`;
const DAY = '(\\d{1,2})(?:st|nd|rd|th|er)?';
const YEAR = '(20\\d{2})';

const iso = (y: number, m: number, d: number): string | null => {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
};

// The one date written in the text, or null if there is none, several, or it is unclear.
export function dateIn(text: string): string | null {
  const found = new Set<string | null>();
  const each = (pattern: string, read: (m: string[]) => string | null) => {
    for (const m of text.toLowerCase().matchAll(new RegExp(`(?<![\\p{L}\\d])${pattern}(?![\\p{L}\\d])`, 'gu'))) {
      found.add(read(m.slice(1)));
    }
  };
  each(`${YEAR}-(\\d{2})-(\\d{2})`, ([y, m, d]) => iso(+y, +m, +d));
  each(`${DAY}(?:\\s+of)?\\s+${MONTH},?\\s+${YEAR}`, ([d, m, y]) => iso(+y, MONTHS[m], +d));
  each(`${MONTH}\\s+${DAY},?\\s+${YEAR}`, ([m, d, y]) => iso(+y, MONTHS[m], +d));
  each(`(\\d{1,2})[/.](\\d{1,2})[/.]${YEAR}`, ([a, b, y]) => {
    if (+a <= 12 && +b <= 12 && +a !== +b) return null; // 03/04: March or April?
    return +b > 12 ? iso(+y, +a, +b) : iso(+y, +b, +a);
  });
  return found.size === 1 ? [...found][0] : null;
}

export function weightIn(text: string): number | null {
  const found = [...text.matchAll(/(\d+(?:[.,]\d+)?)\s*%/g)];
  const weight = found.length === 1 ? Number(found[0][1].replace(',', '.')) : NaN;
  return weight >= 0 && weight <= 100 ? weight : null;
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

// True if the quote is in the text and is not cut out of the middle of a word or number.
function quoted(text: string, quote: string): boolean {
  const escaped = quote.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = /^[\p{L}\d]/u.test(quote) ? '(?<![\\p{L}\\d])' : '';
  const end = /[\p{L}\d]$/u.test(quote) ? '(?![\\p{L}\\d])' : '';
  return new RegExp(`${start}${escaped}${end}`, 'iu').test(text);
}

// Null if any item is unusable. Never repairs model output. An empty list is a valid answer.
export function validateDeadlines(raw: unknown, syllabus: string): Proposed[] | null {
  const items = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(items) || items.length > MAX_ITEMS) return null;
  const text = oneLine(syllabus);
  const out: Proposed[] = [];
  for (const item of items as Record<string, unknown>[]) {
    const type = item?.type;
    const title = typeof item?.title === 'string' ? oneLine(item.title) : '';
    const quote = typeof item?.quote === 'string' ? oneLine(item.quote) : '';
    if (type !== 'exam' && type !== 'assignment') return null;
    if (!title || title.length > MAX_TITLE_CHARS) return null;
    if (!quote || quote.length > MAX_QUOTE_CHARS || !quoted(text, quote)) return null;
    out.push({ type, title, quote, date: dateIn(quote), weight: weightIn(quote) });
  }
  return out;
}
