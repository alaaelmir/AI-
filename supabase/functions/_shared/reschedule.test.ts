import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateReschedule, type RescheduleInput } from './reschedule.ts';

const now = new Date('2026-11-02T08:00:00Z');

const input = (over: Partial<RescheduleInput> = {}): RescheduleInput => ({
  startsAt: '2026-11-10T10:00:00Z',
  durationMinutes: 60,
  examDueAt: '2026-11-20T09:00:00Z',
  others: [],
  tzOffsetMinutes: 0,
  dayStartHour: 8,
  dayEndHour: 22,
  maxDayMinutes: 180,
  ...over,
});
const slot = (startsAt: string, durationMinutes: number) => ({ starts_at: startsAt, duration_minutes: durationMinutes });

const err = (i: RescheduleInput) => {
  const r = validateReschedule(i, now);
  return r.ok ? null : r.error;
};

test('accepts a free slot and normalizes to ISO UTC', () => {
  const r = validateReschedule(input({ startsAt: '2026-11-10T11:00:00+01:00' }), now);
  assert.deepEqual(r, { ok: true, startsAt: '2026-11-10T10:00:00.000Z' });
});

test('rejects invalid, past, and after-exam times', () => {
  assert.notEqual(err(input({ startsAt: 'tomorrow' })), null);
  assert.notEqual(err(input({ startsAt: '2026-11-01T10:00:00Z' })), null);
  assert.notEqual(err(input({ startsAt: '2026-11-20T08:01:00Z' })), null); // ends 09:01 > 09:00
  assert.equal(err(input({ startsAt: '2026-11-20T08:00:00Z' })), null); // ends exactly at the exam
});

test('waking hours use the student timezone', () => {
  // 07:30 UTC is 08:30 in UTC+1 (offset -60): inside the window.
  assert.equal(err(input({ startsAt: '2026-11-10T07:30:00Z', tzOffsetMinutes: -60 })), null);
  // Same instant in UTC is 07:30: before 08:00.
  assert.notEqual(err(input({ startsAt: '2026-11-10T07:30:00Z' })), null);
  // Ends after 22:00 local.
  assert.notEqual(err(input({ startsAt: '2026-11-10T21:30:00Z' })), null);
});

test('rejects overlap, allows back-to-back', () => {
  const others = [slot('2026-11-10T10:00:00Z', 60)];
  assert.notEqual(err(input({ startsAt: '2026-11-10T10:30:00Z', others })), null);
  assert.notEqual(err(input({ startsAt: '2026-11-10T09:30:00Z', others })), null);
  assert.equal(err(input({ startsAt: '2026-11-10T11:00:00Z', others })), null);
  assert.equal(err(input({ startsAt: '2026-11-10T09:00:00Z', others })), null);
});

test('enforces the weekly cap over Mon-Sun, only when a limit is given', () => {
  // Week of Mon 2026-11-09: 4 h already planned Mon-Tue.
  const week = [slot('2026-11-09T09:00:00Z', 120), slot('2026-11-10T15:00:00Z', 120)];
  const at = (startsAt: string, durationMinutes: number, weeklyMinutes?: number) =>
    err(input({ startsAt, durationMinutes, others: week, weeklyMinutes }));
  assert.equal(at('2026-11-12T10:00:00Z', 60, 300), null); // 5h exactly
  assert.notEqual(at('2026-11-12T10:00:00Z', 61, 300), null); // 5h01
  assert.equal(at('2026-11-12T10:00:00Z', 120), null); // no limit given: not checked
  // Sunday 15 Nov is still that week; Monday 16 Nov starts a new one.
  assert.notEqual(at('2026-11-15T10:00:00Z', 61, 300), null);
  assert.equal(at('2026-11-16T10:00:00Z', 120, 300), null);
});

test('enforces the daily cap on the student-local day, not the UTC day', () => {
  const others = [slot('2026-11-10T09:00:00Z', 60), slot('2026-11-10T11:00:00Z', 60)]; // 120 min
  assert.equal(err(input({ startsAt: '2026-11-10T13:00:00Z', others })), null); // 180 exactly
  assert.notEqual(err(input({ startsAt: '2026-11-10T13:00:00Z', durationMinutes: 61, others })), null);
  // Different day: free.
  assert.equal(err(input({ startsAt: '2026-11-11T13:00:00Z', durationMinutes: 120, others })), null);
  // UTC+13 (offset -780): 2026-11-10T20:00Z is already 11 Nov local, so it doesn't count with 10 Nov sessions.
  const late = [slot('2026-11-10T09:00:00Z', 120)];
  assert.equal(
    err(input({ startsAt: '2026-11-10T20:00:00Z', durationMinutes: 120, others: late, tzOffsetMinutes: -780, dayEndHour: 24, dayStartHour: 0 })),
    null,
  );
});

test('emergency reschedule needs a break and still refuses night hours', () => {
  const others = [slot('2026-11-10T09:00:00Z', 60)];
  assert.notEqual(err(input({ startsAt: '2026-11-10T10:05:00Z', others, minBreakMinutes: 10 })), null);
  assert.equal(err(input({ startsAt: '2026-11-10T10:10:00Z', others, minBreakMinutes: 10 })), null);
  assert.notEqual(err(input({ startsAt: '2026-11-10T22:00:00Z', maxDayMinutes: 300, minBreakMinutes: 10 })), null);
});
