// Reading helpers for the summary page. They mark up the saved text and never change a word.
import { summaryParts } from './paragraphs.ts';

export type SectionId = 'overview' | 'points' | 'takeaway';
export type Section = { id: SectionId; sentences: string[] };

export function summarySections(text: string): Section[] {
  const { overview, points, takeaway } = summaryParts(text);
  const all: Section[] = [
    { id: 'overview', sentences: overview ? [overview] : [] },
    { id: 'points', sentences: points },
    { id: 'takeaway', sentences: takeaway ? [takeaway] : [] },
  ];
  return all.filter((s) => s.sentences.length > 0);
}

// A sentence that says it is defining something.
export function isDefinition(sentence: string): boolean {
  return /\b(refers to|(is|are) defined as|(is|are) called|(is|are) known as|means that)\b/i.test(sentence);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A concept as written in a text, singular or plural.
const pattern = (concept: string) => `(?<![\\p{L}\\p{N}])${escape(concept.replace(/s$/i, ''))}(e?s)?(?![\\p{L}\\p{N}])`;

export type Segment = { text: string; kind: 'plain' | 'concept' | 'code' };

// Splits a sentence so that concepts and `code` can be shown differently.
export function segments(sentence: string, concepts: string[]): Segment[] {
  const names = [...concepts].filter(Boolean).sort((a, b) => b.length - a.length).map(pattern);
  const marks = new RegExp(['`[^`]+`', ...names].join('|'), 'giu');
  const out: Segment[] = [];
  let from = 0;
  for (const m of sentence.matchAll(marks)) {
    if (m.index > from) out.push({ text: sentence.slice(from, m.index), kind: 'plain' });
    out.push(m[0].startsWith('`') ? { text: m[0].slice(1, -1), kind: 'code' } : { text: m[0], kind: 'concept' });
    from = m.index + m[0].length;
  }
  if (from < sentence.length) out.push({ text: sentence.slice(from), kind: 'plain' });
  return out;
}

// Where the summary first mentions a concept, or null when it does not.
export function findConcept(sections: Section[], concept: string): { section: SectionId; index: number } | null {
  const re = new RegExp(pattern(concept), 'iu');
  for (const s of sections) {
    const index = s.sentences.findIndex((sentence) => re.test(sentence));
    if (index >= 0) return { section: s.id, index };
  }
  return null;
}
