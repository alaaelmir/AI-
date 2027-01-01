import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dateIn, validateDeadlines, weightIn } from './validate-deadlines.ts';

test('reads a date only when the day, month and year are all written', () => {
  const dates: [string, string | null][] = [
    ['Midterm on 2027-03-12', '2027-03-12'],
    ['Midterm: 12 March 2027', '2027-03-12'],
    ['Midterm: Friday 12th of March, 2027', '2027-03-12'],
    ['Due March 12, 2027', '2027-03-12'],
    ['Due Sept. 3rd 2027', '2027-09-03'],
    ['Examen le 1er février 2027', '2027-02-01'],
    ['Rendu le 25/12/2027', '2027-12-25'],
    ['Due 12/25/2027', '2027-12-25'],
    ['Due 05/05/2027', '2027-05-05'],
    ['Midterm on 12 March', null], // no year
    ['Midterm in March 2027', null], // no day
    ['Due 03/04/2027', null], // day and month cannot be told apart
    ['Due 31 February 2027', null],
    ['Due 12 March 2027 or 19 March 2027', null],
    ['Chapter 3, week 4', null],
  ];
  for (const [text, date] of dates) assert.equal(dateIn(text), date, text);
});

test('reads a weight only when exactly one percentage is written', () => {
  assert.equal(weightIn('Midterm 30%'), 30);
  assert.equal(weightIn('Midterm 12,5 %'), 12.5);
  assert.equal(weightIn('Midterm 30%, final 50%'), null);
  assert.equal(weightIn('Midterm 300%'), null);
  assert.equal(weightIn('Midterm'), null);
});

const syllabus = 'Week 1: intro.\nMidterm exam: 12 March 2027 (30%).\nProject report due in May.';
const item = (over: Record<string, unknown> = {}) =>
  ({ type: 'exam', title: ' Midterm ', quote: 'Midterm exam: 12 March 2027 (30%)', ...over });

test('takes the date and weight from the quoted line, never from the model', () => {
  const out = validateDeadlines({ items: [
    item({ date: '2031-01-01', weight: 99 }),
    item({ type: 'assignment', title: 'Report', quote: 'project report   due in May.' }),
  ] }, syllabus);
  assert.deepEqual(out, [
    { type: 'exam', title: 'Midterm', quote: 'Midterm exam: 12 March 2027 (30%)', date: '2027-03-12', weight: 30 },
    { type: 'assignment', title: 'Report', quote: 'project report due in May.', date: null, weight: null },
  ]);
  assert.deepEqual(validateDeadlines({ items: [] }, syllabus), []);
});

test('rejects the whole result on any unusable item', () => {
  for (const over of [
    { type: 'quiz' }, { title: '  ' }, { title: 'x'.repeat(151) }, { quote: '' }, { quote: 'Final exam: 1 June 2027' },
    { quote: '2 March 2027 (30%)' }, // cut out of the middle of "12 March"
  ]) {
    assert.equal(validateDeadlines({ items: [item(), item(over)] }, syllabus), null, JSON.stringify(over));
  }
  assert.equal(validateDeadlines(null, syllabus), null);
  assert.equal(validateDeadlines({ items: Array(31).fill(item()) }, syllabus), null);
});
