import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildContext, type CopilotData, validateCopilot } from './copilot.ts';

const now = new Date('2027-01-04T07:00:00Z');
const data: CopilotData = {
  courses: [
    { id: 'c1', code: 'MATH', name: 'Analysis', archived: false },
    { id: 'c2', code: 'OLD', name: 'Last year', archived: true },
  ],
  items: [
    { id: 'i1', course_id: 'c1', type: 'exam', title: 'Midterm', due_at: '2027-01-08T09:00:00Z', done: false },
    { id: 'i2', course_id: 'c1', type: 'assignment', title: 'Sheet 1', due_at: '2027-01-02T09:00:00Z', done: false },
    { id: 'i3', course_id: 'c1', type: 'assignment', title: 'Handed in', due_at: '2027-01-09T09:00:00Z', done: true },
    { id: 'i4', course_id: 'c2', type: 'exam', title: 'Archived exam', due_at: '2027-01-09T09:00:00Z', done: false },
  ],
  sessions: [
    { exam_id: 'i1', topic: 'Limits', starts_at: '2027-01-05T08:00:00Z', duration_minutes: 60, done: false },
    { exam_id: 'i1', topic: 'Far away', starts_at: '2027-03-01T08:00:00Z', duration_minutes: 60, done: false },
  ],
  documents: [{ id: 'd1', course_id: 'c1', title: 'Lecture 1' }],
  attempts: [
    { document_id: 'd1', score: 2, total: 10, created_at: '2027-01-01T10:00:00Z' },
    { document_id: 'd1', score: 7, total: 10, created_at: '2027-01-03T10:00:00Z' },
  ],
};

test('context: open work only, in local time, with the latest quiz score', () => {
  const { text, refs } = buildContext(data, now, -60);
  assert.match(text, /Now: Monday 2027-01-04 08:00/);
  assert.match(text, /D1 assignment "Sheet 1" \(MATH\) due 2027-01-02 10:00, overdue/);
  assert.match(text, /D2 exam "Midterm" \(MATH\) due 2027-01-08 10:00, in 4 days/);
  assert.match(text, /S1 "Limits" for "Midterm" 2027-01-05 09:00, 60 min/);
  assert.match(text, /Q1 lecture "Lecture 1" \(MATH\): 7\/10/);
  assert.doesNotMatch(text, /Handed in|Archived exam|Far away|2\/10/);
  assert.equal(refs.get('D2'), 'Midterm');
});

test('context: nothing to talk about when there is no open work and no result', () => {
  const empty = { ...data, items: [], sessions: [], documents: [], attempts: [] };
  assert.equal(buildContext(empty, now, 0).refs.size, 0);
});

test('reply: refs must be ones that were sent; nothing is repaired', () => {
  const refs = new Map([['D1', 'Sheet 1'], ['S1', 'Limits']]);
  assert.deepEqual(validateCopilot({ answer: ' Do sheet 1. ', refs: ['D1', 'D1'] }, refs), { answer: 'Do sheet 1.', refs: ['Sheet 1'] });
  assert.deepEqual(validateCopilot({ answer: 'Rest.', refs: [] }, refs), { answer: 'Rest.', refs: [] });
  assert.equal(validateCopilot({ answer: 'x', refs: ['D9'] }, refs), null);
  assert.equal(validateCopilot({ answer: '', refs: [] }, refs), null);
  assert.equal(validateCopilot({ answer: 'x'.repeat(1501), refs: [] }, refs), null);
  assert.equal(validateCopilot({ answer: 'x' }, refs), null);
  assert.equal(validateCopilot(null, refs), null);
});
