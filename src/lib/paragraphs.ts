// Breaks a long block of prose into short paragraphs for reading. Text that already has line
// breaks is kept as written. A sentence ends before a capital or an Arabic letter, so "e.g. the"
// and "3.5" stay together.
export function paragraphs(text: string, target = 320): string[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return lines;
  const out: string[] = [];
  let current = '';
  for (const sentence of lines[0].split(/(?<=[.!?؟])\s+(?=[\p{Lu}\u0600-\u06FF])/u)) {
    current = current ? `${current} ${sentence}` : sentence;
    if (current.length >= target) {
      out.push(current);
      current = '';
    }
  }
  if (current) out.push(current);
  return out;
}

export type SummaryParts = { overview: string; points: string[]; takeaway: string | null };

// Lays a prose summary out as an overview, points and a takeaway, without changing a word. The
// last sentence is a takeaway only when it says so itself.
export function summaryParts(text: string): SummaryParts {
  const sentences = paragraphs(text, 0).flatMap((p) => p.split(/(?<=[.!?؟])\s+(?=[\p{Lu}\u0600-\u06FF])/u));
  const [overview = '', ...points] = sentences;
  const last = points[points.length - 1] ?? '';
  const closes = /^(the key takeaway|the main takeaway|overall|ultimately|in short|in summary|in conclusion|en résumé|en conclusion|globalement)\b/i;
  return { overview, points: closes.test(last) ? points.slice(0, -1) : points, takeaway: closes.test(last) ? last : null };
}
