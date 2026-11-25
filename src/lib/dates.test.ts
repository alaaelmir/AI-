import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daysLeft, parseDueDate } from './dates.ts';

test('parseDueDate: valid date is 23:59 local that day', () => {
  const d = parseDueDate('2026-12-01');
  assert.ok(d);
  assert.deepEqual(
    [d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()],
    [2026, 11, 1, 23, 59],
  );
});

test('parseDueDate: leap years', () => {
  assert.ok(parseDueDate('2024-02-29'));
  assert.equal(parseDueDate('2023-02-29'), null);
});

test('parseDueDate: rejects impossible dates', () => {
  assert.equal(parseDueDate('2026-02-30'), null);
  assert.equal(parseDueDate('2026-13-01'), null);
  assert.equal(parseDueDate('2026-00-10'), null);
});

test('parseDueDate: rejects bad formats, trims spaces', () => {
  for (const bad of ['12/01/2026', '2026-1-5', '', 'tomorrow']) {
    assert.equal(parseDueDate(bad), null, bad);
  }
  assert.ok(parseDueDate('  2026-12-01  '));
});

test('daysLeft: tomorrow is 1, yesterday is negative', () => {
  const now = new Date(2026, 10, 4, 12, 0);
  assert.equal(daysLeft(new Date(2026, 10, 5, 12, 0).toISOString(), now), 1);
  assert.equal(daysLeft(new Date(2026, 10, 3, 12, 0).toISOString(), now), -1);
});
