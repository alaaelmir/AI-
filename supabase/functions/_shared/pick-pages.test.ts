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

test('a subject no page names sends the lecture, so the model can judge', () => {
  assert.deepEqual(numbers('What is photosynthesis?'), [1, 2, 3, 4]);
  assert.deepEqual(numbers('What is photosynthesis?', ['How does a heap work?']), [1, 2, 3, 4]);
});

// The two questions Study Buddy refused: slides that never say "key concepts".
const slides = Array.from({ length: 30 }, (_, i) => page(i + 1, 'Software maintenance. ' + 'Teams fix defects and plan releases. '.repeat(15)));
slides[24] = page(25, 'Types of software maintenance: Corrective, Adaptive, Perfective, Preventive.');
const sent = (question: string, earlier: string[] = []) => pickPages(slides, question, earlier, 8000).map((p) => p.page_number);

test('a question about the whole lecture reaches every page within the budget', () => {
  for (const q of ['What are the key concepts?', 'Explain this lecture simply.']) {
    assert.equal(sent(q).length, 30, q);
    assert.equal(sent(q, ['What is a defect?']).length, 30, q);
    assert.ok(pickPages(slides, q, [], 8000).reduce((n, p) => n + p.text.length, 0) <= 8000, q);
  }
});

test('the page listing the maintenance types is picked for the question about them', () => {
  assert.ok(sent('What are the four types of software maintenance explained in this lecture?').includes(25));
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
