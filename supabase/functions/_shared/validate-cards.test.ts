import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateCards } from './validate-cards.ts';

const card = (over: Record<string, unknown> = {}) => ({ front: 'What is a heap?', back: 'A tree kept in priority order.', ...over });
const many = (n: number, over: Record<string, unknown> = {}) =>
  ({ cards: Array.from({ length: n }, (_, i) => card({ front: `Question ${i}?`, ...over })) });

test('accepts 5 to 12 cards and trims text', () => {
  const r = validateCards(many(5, { back: '  An answer.  ' }));
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value[0].back, 'An answer.');
  assert.equal(validateCards(many(12)).ok, true);
});

test('rejects the wrong number of cards and non-objects', () => {
  for (const raw of [null, 'text', {}, { cards: 'no' }, many(4), many(13)]) assert.equal(validateCards(raw).ok, false);
});

test('rejects the whole set for one bad card', () => {
  for (const bad of [null, { front: '' }, { front: '   ' }, card({ back: 5 }), card({ front: 'x'.repeat(301) }), card({ back: 'x'.repeat(801) })]) {
    const raw = many(6);
    raw.cards[3] = bad as never;
    assert.equal(validateCards(raw).ok, false, JSON.stringify(bad)?.slice(0, 60));
  }
});

test('rejects two cards with the same front', () => {
  const raw = many(6);
  raw.cards[1] = card({ front: 'question 0?' }) as never;
  assert.equal(validateCards(raw).ok, false);
});
