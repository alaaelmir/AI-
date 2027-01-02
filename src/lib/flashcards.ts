// Spaced repetition: a card waits longer each time in a row the student knew it, and a miss
// makes it due again at once. Derived from the review history, so nothing else is stored.

export type Flashcard = { id: string; front: string; back: string };
export type Review = { card_id: string; knew: boolean; created_at: string };

const DAY_MS = 86_400_000;
const WAIT_DAYS = [1, 3, 7, 14, 30];

const newest = (reviews: Review[]) => [...reviews].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

// How many times in a row the card was known, counting back from the latest review.
function knownInARow(reviews: Review[]): number {
  const sorted = newest(reviews);
  const missed = sorted.findIndex((r) => !r.knew);
  return missed === -1 ? sorted.length : missed;
}

export const MASTERED_AFTER = 3; // known this often in a row: the next review is a week or more away

// Learning: reviewed but not yet mastered. A card never reviewed is neither.
export function deckStats(cards: { id: string }[], reviews: Review[]) {
  let learning = 0;
  let mastered = 0;
  for (const card of cards) {
    const own = reviews.filter((r) => r.card_id === card.id);
    if (knownInARow(own) >= MASTERED_AFTER) mastered += 1;
    else if (own.length) learning += 1;
  }
  return { learning, mastered };
}

// A copy in random order.
export function shuffled<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// When a card with these reviews is due, in ms. 0 means it was never reviewed.
export function dueAt(reviews: Review[]): number {
  if (reviews.length === 0) return 0;
  const streak = knownInARow(reviews);
  const newestFirst = newest(reviews);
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

// Calendar days from today to a moment: 1 is tomorrow.
export function daysUntil(ms: number, now = new Date()): number {
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((midnight(new Date(ms)) - midnight(now)) / DAY_MS);
}
