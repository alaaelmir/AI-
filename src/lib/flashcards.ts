// Spaced repetition: a card waits longer each time in a row the student knew it, and a miss
// makes it due again at once. Derived from the review history, so nothing else is stored.

export type Flashcard = { id: string; front: string; back: string };
export type Review = { card_id: string; knew: boolean; created_at: string };

const DAY_MS = 86_400_000;
const WAIT_DAYS = [1, 3, 7, 14, 30];

// When a card with these reviews is due, in ms. 0 means it was never reviewed.
export function dueAt(reviews: Review[]): number {
  const newestFirst = [...reviews].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  if (newestFirst.length === 0) return 0;
  const missed = newestFirst.findIndex((r) => !r.knew);
  const streak = missed === -1 ? newestFirst.length : missed;
  const wait = streak === 0 ? 0 : WAIT_DAYS[Math.min(streak, WAIT_DAYS.length) - 1];
  return Date.parse(newestFirst[0].created_at) + wait * DAY_MS;
}

// The cards to study now: longest waiting first, then the ones never seen, in their own order.
export function dueCards<T extends { id: string }>(cards: T[], reviews: Review[], now = new Date()): T[] {
  return cards
    .map((card) => ({ card, due: dueAt(reviews.filter((r) => r.card_id === card.id)) }))
    .filter((x) => x.due <= now.getTime())
    .sort((a, b) => (a.due || Infinity) - (b.due || Infinity) || 0)
    .map((x) => x.card);
}
