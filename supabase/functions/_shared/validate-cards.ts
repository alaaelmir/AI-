// Pure validation for generated flashcards. No Deno/Node APIs (see validate-doc.ts).

export const MIN_CARDS = 5;
export const MAX_CARDS = 12;

export type Card = { front: string; back: string };
export type CardsResult = { ok: true; value: Card[] } | { ok: false; error: string };

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.trim().length <= max ? v.trim() : null;

// Rejects the whole set on the first violation. Never repairs model output.
export function validateCards(raw: unknown): CardsResult {
  const cards = (raw as { cards?: unknown } | null)?.cards;
  if (!Array.isArray(cards) || cards.length < MIN_CARDS || cards.length > MAX_CARDS) return { ok: false, error: 'card count' };
  const value: Card[] = [];
  const seen = new Set<string>();
  for (const c of cards as Record<string, unknown>[]) {
    const front = text(c?.front, 300);
    const back = text(c?.back, 800);
    if (front === null || back === null) return { ok: false, error: 'bad card' };
    if (seen.has(front.toLowerCase())) return { ok: false, error: 'duplicate card' };
    seen.add(front.toLowerCase());
    value.push({ front, back });
  }
  return { ok: true, value };
}
