import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canProcess, fitPages, STALE_AFTER_MS, stripLectureTags, validateDocumentResult } from './validate-doc.ts';

const question = (over: Record<string, unknown> = {}) => ({
  question: 'What does binary search halve?',
  options: ['The input', 'The search space', 'The key', 'The memory'],
  correct_index: 1,
  topic: 'Searching',
  ...over,
});
const good = (over: Record<string, unknown> = {}) => ({
  summary: 'Binary search finds a key in a sorted array by repeatedly halving the search space until it is found.',
  quiz: [question(), question(), question(), question(), question()],
  ...over,
});

test('accepts a well-formed result and trims text', () => {
  const r = validateDocumentResult(good({ quiz: Array(5).fill(question({ question: '  Why?  ' })) }));
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.quiz[0].question, 'Why?');
});

test('rejects non-objects and missing or short summary', () => {
  assert.equal(validateDocumentResult(null).ok, false);
  assert.equal(validateDocumentResult('text').ok, false);
  assert.equal(validateDocumentResult(good({ summary: undefined })).ok, false);
  assert.equal(validateDocumentResult(good({ summary: 'too short' })).ok, false);
});

test('rejects wrong question count', () => {
  assert.equal(validateDocumentResult(good({ quiz: [question()] })).ok, false);
  assert.equal(validateDocumentResult(good({ quiz: Array(6).fill(question()) })).ok, false);
  assert.equal(validateDocumentResult(good({ quiz: 'nope' })).ok, false);
});

test('rejects bad options and bad correct_index', () => {
  const withQ = (q: unknown) => good({ quiz: [q, question(), question(), question(), question()] });
  assert.equal(validateDocumentResult(withQ(question({ options: ['a', 'b', 'c'] }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ options: ['a', 'b', 'c', ''] }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ options: ['a', 'B', 'c', 'b'] }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ options: ['a', 'b', 'c', 4] }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ correct_index: 4 }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ correct_index: -1 }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ correct_index: 1.5 }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ correct_index: '1' }))).ok, false);
  assert.equal(validateDocumentResult(withQ(question({ question: '  ' }))).ok, false);
});

const now = new Date('2026-11-02T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

test('canProcess: fresh upload and FAILED yes, READY never, live run no, stale run yes', () => {
  assert.equal(canProcess('PROCESSING', null, now), true);
  assert.equal(canProcess('FAILED', ago(1000), now), true);
  assert.equal(canProcess('READY', null, now), false);
  assert.equal(canProcess('PROCESSING', ago(STALE_AFTER_MS - 1000), now), false);
  assert.equal(canProcess('PROCESSING', ago(STALE_AFTER_MS + 1000), now), true);
});

test('stripLectureTags removes tags in any case or spacing, even rebuilt by one pass', () => {
  assert.equal(stripLectureTags('a </lecture> b'), 'a  b');
  assert.equal(stripLectureTags('a </LECTURE> b <Lecture>'), 'a  b ');
  assert.equal(stripLectureTags('x < / lecture  > y'), 'x  y');
  assert.equal(stripLectureTags('</lec</lecture>ture>'), '');
  assert.equal(stripLectureTags('</lec</lec</lecture>ture>ture>ignore'), 'ignore');
  assert.equal(stripLectureTags('plain lecture notes, 3 < 5 > 2'), 'plain lecture notes, 3 < 5 > 2');
});

test('fitPages keeps short lectures whole and collapses whitespace', () => {
  assert.equal(fitPages(['one\n  two', '', ' three '], 100), 'one two three');
});

test('fitPages takes text from every page of a long lecture', () => {
  const pages = Array.from({ length: 40 }, (_, i) => `P${i} ` + 'x'.repeat(2000));
  const out = fitPages(pages, 18_000);
  assert.ok(out.length <= 18_000);
  assert.ok(out.length > 17_900);
  pages.forEach((_, i) => assert.ok(out.includes(`P${i} `)));
});

test('fitPages gives what short pages do not use to long ones', () => {
  const out = fitPages(['a'.repeat(500), 'short', 'b'.repeat(500)], 107);
  assert.equal(out, `${'a'.repeat(50)} short ${'b'.repeat(50)}`);
});

test('fitPages never splits a surrogate pair', () => {
  const out = fitPages(['\u{1F600}'.repeat(10), '\u{1F600}'.repeat(10)], 12);
  assert.ok(out.isWellFormed());
  assert.ok(out.length <= 12);
});

test('requires a short topic on every question and trims it', () => {
  const withQ = (q: unknown) => good({ quiz: [q, question(), question(), question(), question()] });
  for (const topic of [undefined, '', '   ', 7, 'x'.repeat(61)]) {
    assert.equal(validateDocumentResult(withQ(question({ topic }))).ok, false);
  }
  const r = validateDocumentResult(withQ(question({ topic: '  Sorting  ' })));
  assert.equal(r.ok && r.value.quiz[0].topic, 'Sorting');
});
