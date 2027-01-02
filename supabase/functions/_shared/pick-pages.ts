// Chooses the pages of a lecture to send with a chat question (ADR 0012). Keyword matching:
// no embeddings and no new dependency. No Deno/Node APIs (see validate-doc.ts).

import { spread } from './validate-doc.ts';

export type Page = { page_number: number; text: string };

const PAGE_CHARS = 3000; // so one long page cannot crowd out the others

// Words that say nothing about the subject of a question.
const COMMON = new Set(('a an and are as at be but by can could do does did example examples explain for from give had has have '
  + 'how i in into is it its lecture me mean means more my not of on one or page please say simple simply so some tell '
  + 'than that the their them then there these they this those to us was we were what when where which who why will with '
  + 'would you your again about also any all explained '
  // The wording of the suggested questions: the subject then comes from the earlier ones.
  + 'another answer ask compare practice question real related something understanding world').split(' '));

// Words that ask about the lecture as a whole. Slides rarely contain them, so they match no page.
const OVERVIEW = new Set('key concept concepts main idea ideas topic topics point points overview summary summarize summarise'.split(' '));
const MIN_SHARE = 200; // of each page, when the whole lecture is asked about

const words = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const terms = (s: string): string[] => [...new Set(words(s).filter((w) => w.length > 1 && !COMMON.has(w) && !OVERVIEW.has(w)))];

export function pickPages(pages: Page[], question: string, earlier: string[], maxChars: number): Page[] {
  const written = pages
    .map((p) => ({ page_number: p.page_number, text: p.text.replace(/\s+/g, ' ').trim() }))
    .filter((p) => p.text);
  // "Give me an example" names no subject, so the earlier questions supply it.
  const own = terms(question);
  const overview = !own.length && words(question).some((w) => OVERVIEW.has(w));
  const query = own.length || overview ? own : terms(earlier.join(' '));

  let ranked: Page[] = [];
  if (query.length) {
    const counts = written.map((p) => {
      const c = new Map<string, number>();
      for (const w of words(p.text)) c.set(w, (c.get(w) ?? 0) + 1);
      return c;
    });
    // A word found on few pages says more than one found on all of them.
    const weight = query.map((t) => Math.log(1 + written.length / (counts.filter((c) => c.has(t)).length || 1)));
    ranked = written
      .map((p, i) => ({ p, score: query.reduce((sum, t, k) => sum + weight[k] * Math.min(counts[i].get(t) ?? 0, 3), 0) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.p.page_number - b.p.page_number)
      .map((x) => x.p);
  }

  // No subject, or a subject no page names (a synonym, another language): send a piece of every
  // page and let the model decide whether the lecture covers it.
  let pageChars = PAGE_CHARS;
  if (!ranked.length) {
    // A very long lecture: pages from all of it, not only as many of the first ones as fit.
    ranked = spread(written, Math.max(1, Math.floor(maxChars / MIN_SHARE)));
    pageChars = Math.min(PAGE_CHARS, Math.max(MIN_SHARE, Math.floor(maxChars / (ranked.length || 1))));
  }

  const picked: Page[] = [];
  let left = maxChars;
  for (const p of ranked) {
    const text = p.text.slice(0, Math.min(pageChars, left)).replace(/[\uD800-\uDBFF]$/, '');
    if (!text) break;
    picked.push({ page_number: p.page_number, text });
    left -= text.length;
  }
  return picked.sort((a, b) => a.page_number - b.page_number);
}
