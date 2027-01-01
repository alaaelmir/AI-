import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkDrafts } from './deadline-import.ts';

const existing = [{ type: 'exam' as const, title: 'Midterm Exam', due_at: new Date(2027, 2, 12, 23, 59).toISOString() }];
const draft = (title: string, date = '', type: 'exam' | 'assignment' = 'exam') => ({ type, title, date });

test('an item with the same type and title as a saved one is a duplicate', () => {
  assert.deepEqual(checkDrafts([draft('  midterm   exam ', '2027-06-01')], existing), ['duplicate']);
  assert.deepEqual(checkDrafts([draft('Midterm Exam', '', 'assignment')], existing), [null]);
});

test('same type and day under another title is only flagged', () => {
  assert.deepEqual(
    checkDrafts([draft('Partial', '2027-03-12'), draft('Essay', '2027-03-12', 'assignment')], existing),
    ['same-date', null],
  );
});

test('a repeat within the proposal is a duplicate unless the date differs', () => {
  assert.deepEqual(
    checkDrafts([draft('Quiz', '2027-04-01'), draft('quiz', '2027-04-01'), draft('Quiz', '2027-05-01')], []),
    [null, 'duplicate', null],
  );
});
