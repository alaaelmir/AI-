import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clashesBusy } from './busy.ts';
import { validateReschedule } from './reschedule.ts';
import { validatePlan } from './validate.ts';

// 2027-01-04 is a Monday.
const at = (iso: string) => Date.parse(iso);
const monday = [{ weekday: 0, start_minute: 600, end_minute: 720 }];
const now = new Date('2027-01-01T00:00:00Z');
const rules = { weeklyHours: 1, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 60, busy: monday };
const exams = [{ id: 'e', due_at: '2027-02-01T00:00:00Z' }];
const plan = (starts_at: string) => ({ sessions: [{ exam_id: 'e', topic: 't', starts_at, duration_minutes: 60 }] });

test('a session clashes when it overlaps a busy time on that weekday', () => {
  assert.equal(clashesBusy(at('2027-01-04T09:30:00Z'), 60, 0, monday), true);
  assert.equal(clashesBusy(at('2027-01-04T10:30:00Z'), 30, 0, monday), true);
  assert.equal(clashesBusy(at('2027-01-05T10:30:00Z'), 30, 0, monday), false);
});

test('a session may end when the busy time starts, or start when it ends', () => {
  assert.equal(clashesBusy(at('2027-01-04T09:00:00Z'), 60, 0, monday), false);
  assert.equal(clashesBusy(at('2027-01-04T12:00:00Z'), 60, 0, monday), false);
});

test('busy times are on the local clock', () => {
  // UTC+2 (offset -120): 08:30Z is 10:30 local.
  assert.equal(clashesBusy(at('2027-01-04T08:30:00Z'), 30, -120, monday), true);
  // UTC-5 (offset 300): Tuesday 03:00Z is still Monday 22:00 local.
  assert.equal(clashesBusy(at('2027-01-05T03:00:00Z'), 30, 300, [{ weekday: 0, start_minute: 1300, end_minute: 1440 }]), true);
});

test('a plan with a session in a busy time is rejected', () => {
  const r = validatePlan(plan('2027-01-04T11:00:00Z'), exams, rules, now);
  assert.deepEqual(r, { ok: false, error: 'session during a busy time' });
});

test('busy time does not count toward the daily or weekly limits', () => {
  assert.equal(validatePlan(plan('2027-01-04T13:00:00Z'), exams, rules, now).ok, true);
});

test('moving a session into a busy time is refused', () => {
  const move = (startsAt: string) => validateReschedule({
    startsAt, durationMinutes: 60, examDueAt: exams[0].due_at, others: [], tzOffsetMinutes: 0,
    dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 60, weeklyMinutes: 60, busy: monday,
  }, now);
  assert.deepEqual(move('2027-01-04T11:00:00Z'), { ok: false, error: 'That is during a busy time.' });
  assert.equal(move('2027-01-04T13:00:00Z').ok, true);
});
