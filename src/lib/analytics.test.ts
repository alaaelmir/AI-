import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courseProgress, latestQuizScores, weeklyStudyHours } from './analytics.ts';

const now = new Date('2027-01-07T12:00:00'); // Thursday of the week starting Monday 4 Jan

test('weekly hours count done sessions and completed focus timers, not plans', () => {
  const rows = weeklyStudyHours(
    [
      { starts_at: '2027-01-05T10:00:00', duration_minutes: 60, done: true },
      { starts_at: '2027-01-06T10:00:00', duration_minutes: 90, done: false },
      { starts_at: '2026-12-29T10:00:00', duration_minutes: 30, done: true },
    ],
    [
      { started_at: '2027-01-04T18:00:00', focus_minutes: 30, completed: true },
      { started_at: '2027-01-04T19:00:00', focus_minutes: 25, completed: false },
    ],
    now,
    2,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].hours, 0.5);
  assert.equal(rows[1].hours, 1.5);
});

test('a week with no study is still listed, at zero hours', () => {
  const rows = weeklyStudyHours([], [], now, 3);
  assert.deepEqual(rows.map((r) => r.hours), [0, 0, 0]);
});

test('quiz scores keep the latest attempt of each lecture', () => {
  const result = latestQuizScores(
    [{ id: 'a', title: 'Graphs' }, { id: 'b', title: 'Sort' }, { id: 'c', title: 'Untaken' }],
    [
      { document_id: 'a', score: 2, total: 4, created_at: '2027-01-01T00:00:00Z' },
      { document_id: 'a', score: 3, total: 4, created_at: '2027-01-03T00:00:00Z' },
      { document_id: 'b', score: 1, total: 2, created_at: '2027-01-02T00:00:00Z' },
    ],
  );
  assert.equal(result.average, 63);
  assert.deepEqual(result.rows.map((r) => r.percent), [75, 50]);
});

test('quiz scores are empty when nothing was attempted', () => {
  assert.deepEqual(latestQuizScores([{ id: 'a', title: 'Graphs' }], []), { average: null, rows: [] });
});

test('course progress ignores archived courses and empty courses stay at 0', () => {
  const rows = courseProgress(
    [
      { id: 'c1', name: 'Algo', archived: false },
      { id: 'c2', name: 'Old', archived: true },
      { id: 'c3', name: 'New', archived: false },
    ],
    [
      { course_id: 'c1', done: true },
      { course_id: 'c1', done: false },
      { course_id: 'c2', done: true },
    ],
  );
  assert.deepEqual(rows, [
    { id: 'c1', name: 'Algo', done: 1, total: 2, percent: 50 },
    { id: 'c3', name: 'New', done: 0, total: 0, percent: 0 },
  ]);
});
