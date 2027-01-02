import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgeBoard, badges, currentStreak, longestStreak, totalXp, weekXp, type XpEvent } from './rewards.ts';

// Thursday 2026-12-31, local noon.
const now = new Date(2026, 11, 31, 12);
const on = (day: number, kind: XpEvent['kind'] = 'session', points = 10, hour = 12): XpEvent =>
  ({ kind, points, created_at: new Date(2026, 11, day, hour).toISOString() });

test('no events means nothing earned', () => {
  assert.equal(totalXp([]), 0);
  assert.equal(currentStreak([], now), 0);
  assert.equal(longestStreak([]), 0);
  assert.deepEqual(badges([]), []);
});

test('the streak counts days in a row, not events', () => {
  assert.equal(currentStreak([on(31), on(31), on(30), on(29), on(27)], now), 3);
});

test('a streak survives until the end of today, then ends', () => {
  assert.equal(currentStreak([on(30), on(29)], now), 2);
  assert.equal(currentStreak([on(29), on(28)], now), 0);
});

test('a streak uses local days and crosses the year', () => {
  assert.equal(currentStreak([on(31, 'session', 10, 0), on(30, 'session', 10, 23)], now), 2);
  assert.equal(currentStreak([on(32), on(31)], new Date(2027, 0, 1, 12)), 2);
});

test('week XP starts on Monday', () => {
  assert.equal(weekXp([on(31), on(28, 'item', 20), on(27, 'item', 20)], now), 30);
});

test('badges follow the rules and streak badges stay after the streak ends', () => {
  const events = [on(1), on(2), on(3), ...[11, 12, 13, 14, 15].map((d) => on(d, 'quiz'))];
  assert.deepEqual(badges(events), ['First session', '3-day streak', '5 quizzes']);
  assert.equal(currentStreak(events, now), 0);
  assert.equal(longestStreak(events), 5);
  assert.ok(badges([on(1, 'item', 500)]).includes('500 XP'));
  assert.deepEqual(badgeBoard([]).map((b) => b.earned), [false, false, false, false, false, false]);
  assert.equal(badgeBoard(events).filter((b) => b.earned).length, 3);
});
