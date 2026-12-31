import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickPages } from './pick-pages.ts';

const page = (page_number: number, text: string) => ({ page_number, text });
const pages = [
  page(1, 'Course introduction and grading rules.'),
  page(2, 'A heap is a tree that keeps the largest key at the root.'),
  page(3, 'A queue serves the oldest element first.'),
  page(4, 'Heap sort builds a heap, then removes the root repeatedly.'),
];
const numbers = (question: string, earlier: string[] = [], max = 8000) =>
  pickPages(pages, question, earlier, max).map((p) => p.page_number);

test('picks the pages that share words with the question, in page order', () => {
  assert.deepEqual(numbers('How does a heap work?'), [2, 4]);
  assert.deepEqual(numbers('What is a QUEUE?'), [3]);
});

test('finds nothing when the lecture does not mention the subject', () => {
  assert.deepEqual(numbers('What is photosynthesis?'), []);
  assert.deepEqual(numbers('What is photosynthesis?', ['How does a heap work?']), []);
});

test('a follow-up without a subject uses the earlier question', () => {
  assert.deepEqual(numbers('Can you give me an example?', ['What is a queue?']), [3]);
});

test('a general first question gets the start of the lecture', () => {
  assert.deepEqual(numbers('Can you explain this lecture?'), [1, 2, 3, 4]);
});

test('stays within the budget and keeps the best page', () => {
  const picked = pickPages(pages, 'heap sort', [], 40);
  assert.deepEqual(picked.map((p) => p.page_number), [4]);
  assert.ok(picked[0].text.length <= 40);
});

test('one long page cannot take the whole budget', () => {
  const long = [page(1, 'heap '.repeat(2000)), page(2, 'heap example')];
  assert.deepEqual(pickPages(long, 'heap', [], 8000).map((p) => p.page_number), [1, 2]);
});

test('empty pages are never sent', () => {
  assert.deepEqual(pickPages([page(1, ''), page(2, 'heap')], 'explain', [], 8000).map((p) => p.page_number), [2]);
});
