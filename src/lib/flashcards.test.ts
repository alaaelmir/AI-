import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueAt, dueCards, type Review } from './flashcards.ts';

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
