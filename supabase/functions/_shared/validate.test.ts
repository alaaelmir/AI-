import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validatePlan, type Rules } from './validate.ts';

const now = new Date('2026-11-02T08:00:00Z'); // a Monday
const exams = [{ id: 'e1', due_at: '2026-11-20T09:00:00Z' }];

const rules = (over: Partial<Rules> = {}): Rules => ({
  weeklyHours: 5,
  tzOffsetMinutes: 0,
  dayStartHour: 8,
  dayEndHour: 22,
  maxDayMinutes: 180,
  ...over,
});

const ok = { exam_id: 'e1', topic: 'Chapter 1', starts_at: '2026-11-03T10:00:00Z', duration_minutes: 60 };
const plan = (...sessions: object[]) => ({ sessions });
const run = (p: unknown, r: Partial<Rules> = {}) => validatePlan(p, exams, rules(r), now);

test('accepts a valid plan', () => {
  assert.equal(run(plan(ok)).ok, true);
});

test('rejects non-object, missing or empty sessions', () => {
  for (const raw of [null, 'x', {}, { sessions: [] }, { sessions: 'a' }]) {
    assert.equal(run(raw).ok, false);
  }
});

test('rejects unknown exam_id', () => {
  assert.equal(run(plan({ ...ok, exam_id: 'zzz' })).ok, false);
});

test('rejects session after the exam date (FR-2.4)', () => {
  const late = { ...ok, starts_at: '2026-11-20T08:30:00Z', duration_minutes: 60 }; // ends 09:30 > 09:00
  assert.equal(run(plan(late)).ok, false);
});

test('accepts a session ending exactly at the exam time', () => {
  const edge = { ...ok, starts_at: '2026-11-20T08:00:00Z', duration_minutes: 60 };
  assert.equal(run(plan(edge)).ok, true);
});

test('rejects sessions in the past', () => {
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-01T10:00:00Z' })).ok, false);
});

test('rejects bad duration and bad dates', () => {
  for (const bad of [{ duration_minutes: 4 }, { duration_minutes: 481 }, { duration_minutes: 30.5 },
    { duration_minutes: '60' }, { starts_at: 'not a date' }, { starts_at: 5 }, { topic: '  ' }]) {
    assert.equal(run(plan({ ...ok, ...bad })).ok, false);
  }
});

test('rejects a week over the weekly hours cap', () => {
  const a = { ...ok, starts_at: '2026-11-03T10:00:00Z', duration_minutes: 120 };
  const b = { ...ok, starts_at: '2026-11-04T10:00:00Z', duration_minutes: 120 };
  assert.equal(run(plan(a, b), { weeklyHours: 3 }).ok, false); // 4h > 3h
  assert.equal(run(plan(a, b), { weeklyHours: 4 }).ok, true); // exactly 4h
});

test('weekly cap is per week, not total', () => {
  const wk1 = { ...ok, starts_at: '2026-11-03T10:00:00Z', duration_minutes: 120 };
  const wk2 = { ...ok, starts_at: '2026-11-10T10:00:00Z', duration_minutes: 120 };
  assert.equal(run(plan(wk1, wk2), { weeklyHours: 2 }).ok, true);
});

test('Sunday and next Monday fall in different weeks', () => {
  const sun = { ...ok, starts_at: '2026-11-08T10:00:00Z', duration_minutes: 120 };
  const mon = { ...ok, starts_at: '2026-11-09T10:00:00Z', duration_minutes: 120 };
  assert.equal(run(plan(sun, mon), { weeklyHours: 2 }).ok, true);
});

test('rejects more than 60 sessions', () => {
  const many = Array.from({ length: 61 }, () => ok);
  assert.equal(run(plan(...many), { weeklyHours: 1000 }).ok, false);
});

test('rejects a session before the waking-hours window', () => {
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T03:00:00Z' })).ok, false); // 3 AM
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T07:59:00Z' })).ok, false);
});

test('accepts a session starting exactly at the window start', () => {
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T08:00:00Z' })).ok, true);
});

test('rejects a session running past the window end, accepts one ending exactly at it', () => {
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T21:30:00Z', duration_minutes: 60 })).ok, false); // ends 22:30
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T21:00:00Z', duration_minutes: 60 })).ok, true); // ends 22:00
});

test('window is evaluated in the student timezone', () => {
  // Student at UTC+1 (getTimezoneOffset = -60). 07:30Z is 08:30 local: allowed.
  const early = { ...ok, starts_at: '2026-11-03T07:30:00Z' };
  assert.equal(run(plan(early), { tzOffsetMinutes: -60 }).ok, true);
  assert.equal(run(plan(early), { tzOffsetMinutes: 0 }).ok, false); // 07:30 UTC-as-local
  // 21:30Z is 22:30 local at UTC+1: past the 22:00 end.
  assert.equal(run(plan({ ...ok, starts_at: '2026-11-03T21:30:00Z', duration_minutes: 30 }), { tzOffsetMinutes: -60 }).ok, false);
});

test('rejects a day over the daily limit, accepts exactly the limit', () => {
  const a = { ...ok, starts_at: '2026-11-03T09:00:00Z', duration_minutes: 120 };
  const b = { ...ok, starts_at: '2026-11-03T13:00:00Z', duration_minutes: 120 };
  assert.equal(run(plan(a, b), { weeklyHours: 10, maxDayMinutes: 200 }).ok, false); // 240 > 200
  assert.equal(run(plan(a, b), { weeklyHours: 10, maxDayMinutes: 240 }).ok, true);
});

test('emergency mode allows a longer day and still rejects a session at night', () => {
  const a = { ...ok, starts_at: '2026-11-03T09:00:00Z', duration_minutes: 150 };
  const b = { ...ok, starts_at: '2026-11-03T12:00:00Z', duration_minutes: 150 };
  assert.equal(run(plan(a, b), { weeklyHours: 10, maxDayMinutes: 180 }).ok, false);
  assert.equal(run(plan(a, b), { weeklyHours: 10, maxDayMinutes: 300, minBreakMinutes: 10 }).ok, true);
  const night = { ...ok, starts_at: '2026-11-03T22:00:00Z', duration_minutes: 30 };
  assert.equal(run(plan(night), { maxDayMinutes: 300, minBreakMinutes: 10 }).ok, false);
});

test('emergency mode rejects sessions closer than the break', () => {
  const a = { ...ok, starts_at: '2026-11-03T09:00:00Z', duration_minutes: 60 };
  const close = { ...ok, starts_at: '2026-11-03T10:05:00Z', duration_minutes: 60 };
  const apart = { ...ok, starts_at: '2026-11-03T10:10:00Z', duration_minutes: 60 };
  assert.equal(run(plan(a, close), { minBreakMinutes: 10 }).ok, false);
  assert.equal(run(plan(a, apart), { minBreakMinutes: 10 }).ok, true);
  assert.equal(run(plan(a, close)).ok, true);
});

test('daily limit counts per local day, not UTC day', () => {
  // At UTC-5 (offset 300): both sessions are on Nov 4 in UTC, but 03:00Z is 22:00 on the 3rd
  // and 07:00Z is 02:00 on the 4th local. Window opened fully so only the day rule is tested.
  const a = { ...ok, starts_at: '2026-11-04T03:00:00Z', duration_minutes: 120 };
  const b = { ...ok, starts_at: '2026-11-04T07:00:00Z', duration_minutes: 120 };
  const open = { tzOffsetMinutes: 300, weeklyHours: 10, dayStartHour: 0, dayEndHour: 24 };
  assert.equal(run(plan(a, b), { ...open, maxDayMinutes: 120 }).ok, true); // 120 each local day
  assert.equal(run(plan(a, b), { ...open, tzOffsetMinutes: 0, maxDayMinutes: 120 }).ok, false); // same UTC day: 240
});

const slot = (starts_at: string, duration_minutes: number) => ({ starts_at, duration_minutes });
const runKept = (p: unknown, kept: ReturnType<typeof slot>[], r: Partial<Rules> = {}, owed?: number) =>
  validatePlan(p, exams, rules(r), now, kept, owed);

test('rejects overlap between new sessions', () => {
  const a = { ...ok, starts_at: '2026-11-03T10:00:00Z', duration_minutes: 60 };
  const b = { ...ok, starts_at: '2026-11-03T10:30:00Z', duration_minutes: 60 };
  assert.equal(run(plan(a, b)).ok, false);
  assert.equal(run(plan(a, { ...b, starts_at: '2026-11-03T11:00:00Z' })).ok, true); // back-to-back
});

test('rejects overlap with a kept session', () => {
  const kept = [slot('2026-11-03T10:30:00Z', 60)];
  assert.equal(runKept(plan(ok), kept).ok, false);
  assert.equal(runKept(plan({ ...ok, starts_at: '2026-11-03T11:30:00Z' }), kept).ok, true);
});

test('kept sessions count toward the daily and weekly caps', () => {
  const kept = [slot('2026-11-03T08:00:00Z', 150)]; // 150 of 180 used on the 3rd
  const later = { ...ok, starts_at: '2026-11-03T14:00:00Z' }; // clear of the kept block
  assert.equal(runKept(plan({ ...later, duration_minutes: 60 }), kept).ok, false); // 210 > 180
  assert.equal(runKept(plan({ ...later, duration_minutes: 30 }), kept).ok, true); // exactly 180
  // Weekly: 4h already done on Mon-Tue, 1h new = 5h exactly; 90 min = 5.5h > 5.
  const week = [slot('2026-11-02T09:00:00Z', 120), slot('2026-11-03T15:00:00Z', 120)];
  assert.equal(runKept(plan({ ...ok, starts_at: '2026-11-04T10:00:00Z', duration_minutes: 60 }), week).ok, true);
  assert.equal(runKept(plan({ ...ok, starts_at: '2026-11-04T10:00:00Z', duration_minutes: 90 }), week).ok, false);
});

test('rebalance: total new minutes must be 80-100% of the minutes owed', () => {
  const at = (h: number, dur: number) => ({ ...ok, starts_at: `2026-11-03T${String(h).padStart(2, '0')}:00:00Z`, duration_minutes: dur });
  const owed = 100;
  assert.equal(runKept(plan(at(10, 100)), [], {}, owed).ok, true); // 100%
  assert.equal(runKept(plan(at(10, 80)), [], {}, owed).ok, true); // exactly 80%
  assert.equal(runKept(plan(at(10, 75)), [], {}, owed).ok, false); // below 80%
  assert.equal(runKept(plan(at(10, 101)), [], {}, owed).ok, false); // grew
  assert.equal(runKept(plan(at(10, 50), at(12, 50)), [], {}, owed).ok, true); // split is fine
});
