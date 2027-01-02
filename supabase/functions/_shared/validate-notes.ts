// Pure validation for a lecture's examples and definitions (ADR 0023). No Deno/Node APIs
// (see validate-doc.ts). Rejects, never repairs. An empty list is valid: the lecture has none.

export type Example = { title: string; text: string };
export type Definition = { term: string; meaning: string };
export type Notes = { examples: Example[]; definitions: Definition[] };

export const MAX_EXAMPLES = 5;
export const MAX_DEFINITIONS = 8;

const fits = (v: unknown, min: number, max: number): v is string =>
  typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
const distinct = (names: string[]) => new Set(names.map((n) => n.toLowerCase())).size === names.length;

export function validateNotes(raw: unknown): Notes | null {
  const r = raw as { examples?: unknown; definitions?: unknown } | null;
  if (!Array.isArray(r?.examples) || !Array.isArray(r.definitions)) return null;
  if (r.examples.length > MAX_EXAMPLES || r.definitions.length > MAX_DEFINITIONS) return null;
  const examples = r.examples as Partial<Example>[];
  const definitions = r.definitions as Partial<Definition>[];
  if (!examples.every((e) => fits(e?.title, 2, 80) && fits(e.text, 20, 500))) return null;
  if (!definitions.every((d) => fits(d?.term, 2, 80) && fits(d.meaning, 10, 300))) return null;
  const out = {
    examples: (examples as Example[]).map((e) => ({ title: e.title.trim(), text: e.text.trim() })),
    definitions: (definitions as Definition[]).map((d) => ({ term: d.term.trim(), meaning: d.meaning.trim() })),
  };
  return distinct(out.examples.map((e) => e.title)) && distinct(out.examples.map((e) => e.text))
    && distinct(out.definitions.map((d) => d.term)) ? out : null;
}
