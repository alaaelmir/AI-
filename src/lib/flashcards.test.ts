import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueAt, dueCards, type Review, deckStats, shuffled, daysUntil } from './flashcards.ts';

const day = 86_400_000;
const t0 = Date.parse('2026-12-01T12:00:00.000Z');
const review = (card_id: string, offsetDays: number, knew: boolean): Review =>
  ({ card_id, knew, created_at: new Date(t0 + offsetDays * day).toISOString() });

test('a new card and a missed card are due at once', () => {
  assert.equal(dueAt([]), 0);
  assert.equal(dueAt([review('a', 0, true), review('a', 1, false)]), t0 + day);
});

test('each correct answer in a row waits longer, up to 30 days', () => {
  const streak = (n: number) => Array.from({ length: n }, (_, i) => review('a', i, true));
  const wait = (n: number) => (dueAt(streak(n)) - Date.parse(streak(n)[n - 1].created_at)) / day;
  assert.deepEqual([1, 2, 3, 4, 5, 9].map(wait), [1, 3, 7, 14, 30, 30]);
});

test('a miss restarts the streak, whatever order the reviews arrive in', () => {
  const reviews = [review('a', 3, true), review('a', 0, true), review('a', 2, false), review('a', 1, true)];
  assert.equal(dueAt(reviews), t0 + 4 * day);
});

test('dueCards lists what is due, longest waiting first and new cards last', () => {
  const cards = ['new', 'later', 'old', 'missed'].map((id) => ({ id }));
  const reviews = [review('later', 0, true), review('old', -10, true), review('missed', 0, false)];
  assert.deepEqual(dueCards(cards, reviews, new Date(t0 + day / 2)).map((c) => c.id), ['old', 'missed', 'new']);
});

test('deckStats: mastered needs three in a row, a miss sends a card back to learning', () => {
  const review = (card_id: string, knew: boolean, day: number) => ({ card_id, knew, created_at: `2026-01-0${day}T00:00:00Z` });
  const cards = [{ id: 'new' }, { id: 'twice' }, { id: 'thrice' }, { id: 'missed' }];
  const reviews = [
    review('twice', true, 1), review('twice', true, 2),
    review('thrice', true, 1), review('thrice', true, 2), review('thrice', true, 3),
    review('missed', true, 1), review('missed', true, 2), review('missed', true, 3), review('missed', false, 4),
  ];
  assert.deepEqual(deckStats(cards, reviews), { learning: 2, mastered: 1 });
});

test('shuffled keeps every item and leaves the input alone', () => {
  const items = [1, 2, 3, 4];
  assert.deepEqual(shuffled(items, () => 0), [2, 3, 4, 1]);
  assert.deepEqual(items, [1, 2, 3, 4]);
});

test('daysUntil counts calendar days, not periods of 24 hours', () => {
  const now = new Date(2027, 0, 2, 23, 0);
  assert.equal(daysUntil(new Date(2027, 0, 2, 23, 30).getTime(), now), 0);
  assert.equal(daysUntil(new Date(2027, 0, 3, 0, 30).getTime(), now), 1);
  assert.equal(daysUntil(new Date(2027, 0, 9, 8, 0).getTime(), now), 7);
});
