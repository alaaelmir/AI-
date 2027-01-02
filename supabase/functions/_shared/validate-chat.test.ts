import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseHistory, validateChat } from './validate-chat.ts';

const sent = [2, 4];
const good = { covered: true, answer: ' A heap keeps the largest key at the root. ', pages: [4, 2, 4] };

test('accepts an answer that cites pages that were sent', () => {
  assert.deepEqual(validateChat(good, sent), { covered: true, answer: 'A heap keeps the largest key at the root.', pages: [2, 4] });
});

test('drops the text of a not-covered reply', () => {
  assert.deepEqual(validateChat({ covered: false, answer: 'From my own knowledge...', pages: [] }, sent), { covered: false, answer: '', pages: [] });
});

test('rejects invented pages, missing citations and bad shapes', () => {
  for (const raw of [
    null, 'text', {}, { ...good, pages: [3] }, { ...good, pages: [] }, { ...good, pages: ['2'] },
    { ...good, pages: '2' }, { ...good, answer: '' }, { ...good, answer: 'x'.repeat(1501) }, { ...good, covered: 'yes' },
  ]) assert.equal(validateChat(raw, sent), null, JSON.stringify(raw)?.slice(0, 60));
});

test('an answer from the summary may cite no page, but never an invented one', () => {
  assert.deepEqual(validateChat({ ...good, pages: [] }, sent, true)?.pages, []);
  assert.equal(validateChat({ ...good, pages: [3] }, sent, true), null);
});

test('parseHistory keeps the last two well-formed exchanges, shortened', () => {
  const turn = (q: string) => ({ question: q, answer: 'a'.repeat(900) });
  const out = parseHistory([turn('one'), turn('two'), turn('three')]);
  assert.deepEqual(out?.map((t) => t.question), ['two', 'three']);
  assert.equal(out?.[0].answer.length, 500);
  assert.deepEqual(parseHistory(undefined), []);
  assert.equal(parseHistory('x'), null);
  assert.equal(parseHistory([{ question: 5, answer: 'a' }]), null);
});
