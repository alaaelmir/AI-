import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paragraphs, summaryParts } from './paragraphs.ts';

test('paragraphs groups sentences and keeps every word', () => {
  const text = 'One is here. Two is here. Three is here.';
  assert.deepEqual(paragraphs(text, 20), ['One is here. Two is here.', 'Three is here.']);
});

test('paragraphs does not break inside abbreviations or numbers', () => {
  assert.deepEqual(paragraphs('Costs 3.5 times, e.g. the tests. Then more.', 5),
    ['Costs 3.5 times, e.g. the tests.', 'Then more.']);
});

test('paragraphs keeps existing line breaks and handles empty text', () => {
  assert.deepEqual(paragraphs('A. B.\n\nC.', 1), ['A. B.', 'C.']);
  assert.deepEqual(paragraphs(''), []);
});

test('summaryParts splits off the overview and a takeaway that names itself', () => {
  assert.deepEqual(summaryParts('AI helps. It maps code. It finds bugs. Overall, it helps people.'),
    { overview: 'AI helps.', points: ['It maps code.', 'It finds bugs.'], takeaway: 'Overall, it helps people.' });
  assert.deepEqual(summaryParts('AI helps. It maps code.'), { overview: 'AI helps.', points: ['It maps code.'], takeaway: null });
  assert.deepEqual(summaryParts(''), { overview: '', points: [], takeaway: null });
});
