import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_FILTER, filterSessions, planDays, relativeDay, sessionStatus } from './plan-view.ts';

const now = new Date(2027, 0, 10, 12);
const session = (id: string, day: number, hour: number, done = false, exam_id = 'a') =>
  ({ id, exam_id, done, starts_at: new Date(2027, 0, day, hour).toISOString() });
const courseOf = new Map([['a', 'math'], ['b', 'math'], ['c', 'bio']]);
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

test('every session has exactly one status', () => {
  assert.equal(sessionStatus(session('1', 9, 9, true), now), 'done');
  assert.equal(sessionStatus(session('1', 20, 9, true), now), 'done');
  assert.equal(sessionStatus(session('1', 10, 11), now), 'overdue'); // earlier today
  assert.equal(sessionStatus(session('1', 10, 12), now), 'today');
  assert.equal(sessionStatus(session('1', 10, 23), now), 'today');
  assert.equal(sessionStatus(session('1', 11, 0), now), 'upcoming');
});

test('days are counted by calendar day, not by 24 hours', () => {
  const at = (day: number, hour: number) => relativeDay(session('1', day, hour).starts_at, now);
  assert.deepEqual(
    [at(10, 0), at(11, 0), at(13, 23), at(9, 23), at(7, 1)],
    ['today', 'tomorrow', 'in 3 days', 'yesterday', '3 days ago'],
  );
});

const rows = [
  session('old', 8, 9, true), session('late', 9, 9), session('next', 11, 9, false, 'b'),
  session('bio', 12, 9, false, 'c'), session('bioDone', 12, 10, true, 'c'),
];

test('the default filter is To do: every unfinished session, overdue ones included', () => {
  assert.deepEqual(ids(filterSessions(rows, DEFAULT_FILTER, courseOf, now)), ['late', 'next', 'bio']);
});

test('filters by status, course and exam, together', () => {
  const run = (over: object) => ids(filterSessions(rows, { ...DEFAULT_FILTER, ...over }, courseOf, now));
  assert.deepEqual(run({ status: 'all' }), ['old', 'late', 'next', 'bio', 'bioDone']);
  assert.deepEqual(run({ status: 'done' }), ['old', 'bioDone']);
  assert.deepEqual(run({ status: 'overdue' }), ['late']);
  assert.deepEqual(run({ status: 'all', courseId: 'math' }), ['old', 'late', 'next']);
  assert.deepEqual(run({ examId: 'b' }), ['next']);
  assert.deepEqual(run({ status: 'done', courseId: 'bio' }), ['bioDone']);
  assert.deepEqual(run({ status: 'overdue', courseId: 'bio' }), []);
});

test('a fully finished day is collapsed under All and To do, and opens on request', () => {
  const days = (status: 'all' | 'todo', open: string[] = []) =>
    planDays(rows, { ...DEFAULT_FILTER, status }, courseOf, now, new Set(open));
  for (const status of ['all', 'todo'] as const) {
    const [first] = days(status);
    assert.deepEqual([first.key, first.finished, first.total, ids(first.data)], ['2027-01-08', true, 1, []]);
    assert.deepEqual(ids(days(status, ['2027-01-08'])[0].data), ['old']);
  }
});

test('a day with an unfinished session is never collapsed', () => {
  const day = (status: 'all' | 'todo') =>
    planDays(rows, { ...DEFAULT_FILTER, status }, courseOf, now, new Set()).find((d) => d.key === '2027-01-12')!;
  assert.deepEqual([day('all').finished, ids(day('all').data)], [false, ['bio', 'bioDone']]);
  assert.deepEqual(ids(day('todo').data), ['bio']);
});

test('Done and Overdue show only matching days, opened; today is marked', () => {
  const view = (status: 'done' | 'overdue', list = rows) =>
    planDays(list, { ...DEFAULT_FILTER, status }, courseOf, now, new Set());
  assert.deepEqual(view('done').map((d) => [d.key, d.finished, ids(d.data)]),
    [['2027-01-08', false, ['old']], ['2027-01-12', false, ['bioDone']]]);
  assert.deepEqual(view('overdue').map((d) => d.key), ['2027-01-09']);
  assert.deepEqual(view('overdue', []), []);
  assert.equal(view('overdue', [session('t', 10, 8)])[0].isToday, true);
});
