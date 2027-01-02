import assert from 'node:assert/strict';
import { test } from 'node:test';
import { elapsedMs, focusedMs, focusStats, formatClock, pause, resume, type Run, skip, stateAt, validConfig } from './focus.ts';

const config = { focusMin: 25, breakMin: 5, rounds: 2 };
const min = 60_000;

test('phases follow the elapsed time, with no break after the last round', () => {
  assert.deepEqual(stateAt(config, 0), { phase: 'focus', round: 1, remainingMs: 25 * min, focusedMs: 0 });
  assert.deepEqual(stateAt(config, 25 * min), { phase: 'break', round: 1, remainingMs: 5 * min, focusedMs: 25 * min });
  assert.deepEqual(stateAt(config, 31 * min), { phase: 'focus', round: 2, remainingMs: 24 * min, focusedMs: 26 * min });
  assert.deepEqual(stateAt(config, 55 * min), { phase: 'done', round: 2, remainingMs: 0, focusedMs: 50 * min });
  assert.equal(stateAt(config, 10_000 * min).focusedMs, 50 * min);
});

test('no break configured goes straight to the next round', () => {
  assert.equal(stateAt({ focusMin: 10, breakMin: 0, rounds: 2 }, 10 * min).phase, 'focus');
});

test('time comes from the clock, so a sleeping tab loses nothing and pauses do not count', () => {
  let run: Run = { config, startedAt: 1_000_000, pausedAt: null, pausedMs: 0, objective: '' };
  assert.equal(elapsedMs(run, 1_000_000 + 40 * min), 40 * min);
  run = pause(run, 1_000_000 + 10 * min);
  assert.equal(elapsedMs(run, 1_000_000 + 90 * min), 10 * min);
  assert.equal(pause(run, 1_000_000 + 95 * min), run);
  run = resume(run, 1_000_000 + 90 * min);
  assert.equal(elapsedMs(run, 1_000_000 + 95 * min), 15 * min);
  // A clock moved backwards must not give a negative timer.
  assert.equal(elapsedMs(run, 0), 0);
});

test('config limits', () => {
  assert.ok(validConfig(config));
  for (const bad of [{ focusMin: 0 }, { focusMin: 181 }, { focusMin: 2.5 }, { breakMin: -1 }, { breakMin: 61 }, { rounds: 0 }, { rounds: 13 }, { rounds: NaN }]) {
    assert.ok(!validConfig({ ...config, ...bad }), JSON.stringify(bad));
  }
});

test('clock rounds up, so 00:00 only shows when the time is over', () => {
  assert.equal(formatClock(25 * min), '25:00');
  assert.equal(formatClock(1), '00:01');
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(180 * min), '180:00');
});

test('statistics: today and this week (from Monday), local time', () => {
  const now = new Date(2027, 0, 6, 12); // Wednesday
  const log = (d: Date, focus_minutes: number) => ({ started_at: d.toISOString(), focus_minutes });
  const stats = focusStats([
    log(new Date(2027, 0, 6, 0, 10), 25),
    log(new Date(2027, 0, 4, 0, 0), 50),
    log(new Date(2027, 0, 3, 23, 59), 100),
  ], now);
  assert.deepEqual(stats, { todayMinutes: 25, weekMinutes: 75, weekSessions: 2 });
});

test('skip ends the phase, and skipped focus time is not counted as studied', () => {
  const start: Run = { config, startedAt: 0, pausedAt: null, pausedMs: 0, objective: '' };
  // 10 minutes into the first focus: skip to the break.
  let run = skip(start, 10 * min);
  assert.deepEqual(stateAt(config, elapsedMs(run, 10 * min)), { phase: 'break', round: 1, remainingMs: 5 * min, focusedMs: 25 * min });
  assert.equal(focusedMs(run, 10 * min), 10 * min);
  // Skipping the break changes nothing that was studied.
  run = skip(run, 11 * min);
  assert.equal(stateAt(config, elapsedMs(run, 11 * min)).phase, 'focus');
  assert.equal(focusedMs(run, 11 * min), 10 * min);
  assert.equal(focusedMs(run, 14 * min), 13 * min);
  // Skipping the last focus ends the timer with only the real minutes.
  run = skip(run, 14 * min);
  assert.equal(stateAt(config, elapsedMs(run, 14 * min)).phase, 'done');
  assert.equal(focusedMs(run, 14 * min), 13 * min);
  assert.equal(skip(run, 20 * min), run);
});

test('skip works while paused and keeps the timer paused', () => {
  const paused = pause({ config, startedAt: 0, pausedAt: null, pausedMs: 0, objective: '' }, 2 * min);
  const run = skip(paused, 30 * min);
  assert.equal(run.pausedAt, 2 * min);
  assert.equal(stateAt(config, elapsedMs(run, 60 * min)).phase, 'break');
  assert.equal(focusedMs(run, 60 * min), 2 * min);
});
