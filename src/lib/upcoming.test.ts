import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysLeft } from './dates.ts';
import type { Item } from './types';
import { dueDateText, dueLabel, filterUpcoming, groupUpcoming, splitFeatured, type UpcomingFilter } from './upcoming.ts';

const now = new Date('2026-12-15T12:00:00.000Z');

const item = (id: string, type: Item['type'], course_id: string, due_at: string, done = false): Item => ({
  id, type, course_id, due_at, done, title: id,
  weight: null, est_hours: null, hours_logged: 0, duration_min: null, topics: null,
});

const items = [
  item('late-hw', 'assignment', 'math', '2026-12-10T12:00:00.000Z'),
  item('late-exam', 'exam', 'bio', '2026-12-12T12:00:00.000Z'),
  item('next-hw', 'assignment', 'bio', '2026-12-18T12:00:00.000Z'),
  item('next-exam', 'exam', 'math', '2026-12-20T12:00:00.000Z'),
];

const ids = (filter?: UpcomingFilter, list = items) => filterUpcoming(list, filter, now).map((i) => i.id);
const all = ['late-hw', 'late-exam', 'next-hw', 'next-exam'];

test('filterUpcoming keeps everything, in order, by default', () => {
  assert.deepEqual(ids(), all);
  assert.deepEqual(ids({}), all);
  assert.deepEqual(ids({ type: 'all', courseId: 'all', status: 'all' }), all);
});

test('filterUpcoming filters by type', () => {
  assert.deepEqual(ids({ type: 'assignment' }), ['late-hw', 'next-hw']);
  assert.deepEqual(ids({ type: 'exam' }), ['late-exam', 'next-exam']);
});

test('filterUpcoming filters by course', () => {
  assert.deepEqual(ids({ courseId: 'math' }), ['late-hw', 'next-exam']);
});

test('filterUpcoming filters by status', () => {
  assert.deepEqual(ids({ status: 'overdue' }), ['late-hw', 'late-exam']);
  assert.deepEqual(ids({ status: 'upcoming' }), ['next-hw', 'next-exam']);
});

test('filterUpcoming treats a done item as neither upcoming nor overdue', () => {
  const done = [item('done', 'exam', 'math', '2026-12-10T12:00:00.000Z', true)];
  assert.deepEqual(ids({ status: 'overdue' }, done), []);
  assert.deepEqual(ids({ status: 'upcoming' }, done), []);
});

test('filterUpcoming counts an item as overdue a full day after its due time', () => {
  const edge = [
    item('hours-ago', 'exam', 'math', '2026-12-15T09:00:00.000Z'),
    item('day-ago', 'exam', 'math', '2026-12-14T12:00:00.000Z'),
  ];
  assert.deepEqual(ids({ status: 'overdue' }, edge), ['day-ago']);
  assert.deepEqual(ids({ status: 'upcoming' }, edge), ['hours-ago']);
});

test('filterUpcoming agrees with daysLeft, which the screen uses for its OVERDUE label', () => {
  for (const hours of [-49, -25, -24, -23, -1, 0, 1, 25]) {
    const due = new Date(now.getTime() + hours * 3_600_000).toISOString();
    const overdue = ids({ status: 'overdue' }, [item('x', 'exam', 'math', due)]).length === 1;
    assert.equal(overdue, daysLeft(due, now) < 0, `${hours} hours from now`);
  }
});

test('filterUpcoming combines filters with AND', () => {
  assert.deepEqual(ids({ type: 'exam', courseId: 'bio' }), ['late-exam']);
  assert.deepEqual(ids({ type: 'assignment', status: 'overdue' }), ['late-hw']);
  assert.deepEqual(ids({ type: 'exam', courseId: 'math', status: 'upcoming' }), ['next-exam']);
});

test('filterUpcoming returns an empty list when nothing matches', () => {
  assert.deepEqual(ids({ courseId: 'history' }), []);
  assert.deepEqual(ids({ type: 'exam', courseId: 'math', status: 'overdue' }), []);
  assert.deepEqual(ids({}, []), []);
});

const grouped = (list: Item[]) => groupUpcoming(list, now).map((s) => [s.title, s.items.map((i) => i.id)]);

test('groupUpcoming splits into overdue, next 7 days and later, keeping the order', () => {
  const later = item('later', 'exam', 'math', '2027-01-20T12:00:00.000Z');
  assert.deepEqual(grouped([...items, later]), [
    ['Overdue', ['late-hw', 'late-exam']],
    ['Next 7 days', ['next-hw', 'next-exam']],
    ['Later', ['later']],
  ]);
});

test('groupUpcoming uses the same boundaries as daysLeft', () => {
  const edge = [
    item('day-ago', 'exam', 'math', '2026-12-14T12:00:00.000Z'),
    item('hours-ago', 'exam', 'math', '2026-12-15T06:00:00.000Z'),
    item('in-7', 'exam', 'math', '2026-12-22T12:00:00.000Z'),
    item('after-7', 'exam', 'math', '2026-12-22T12:00:01.000Z'),
  ];
  assert.deepEqual(grouped(edge), [
    ['Overdue', ['day-ago']],
    ['Next 7 days', ['hours-ago', 'in-7']],
    ['Later', ['after-7']],
  ]);
  assert.equal(daysLeft(edge[2].due_at, now), 7);
});

test('groupUpcoming leaves out empty sections', () => {
  assert.deepEqual(grouped([items[2]]), [['Next 7 days', ['next-hw']]]);
  assert.deepEqual(grouped([]), []);
});

test('dueLabel says today and tomorrow instead of in 0 days and in 1 day', () => {
  assert.equal(dueLabel(-2), 'overdue');
  assert.equal(dueLabel(0), 'today');
  assert.equal(dueLabel(1), 'tomorrow');
  assert.equal(dueLabel(3), 'in 3 days');
});

test('dueDateText uses the local calendar day', () => {
  const due = '2027-01-04T22:59:00.000Z';
  const d = new Date(due);
  assert.equal(dueDateText(due), `${d.toLocaleString('en', { weekday: 'short' })} ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`);
});

test('splitFeatured keeps the next item out of the list', () => {
  assert.deepEqual(splitFeatured(items, now), { featured: items[2], rest: [items[0], items[1], items[3]] });
  assert.deepEqual(splitFeatured([items[0], items[1]], now), { featured: items[0], rest: [items[1]] });
  assert.deepEqual(splitFeatured([], now), { featured: null, rest: [] });
});
