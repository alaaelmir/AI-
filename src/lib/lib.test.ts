import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildDashboard } from './dashboard.ts';
import { validateReschedule } from './reschedule.ts';
import type { Item, StudySession } from './types.ts';

const now = new Date(2026, 10, 4, 12, 0); // Wed 4 Nov 2026, local

const item = (over: Partial<Item>): Item => ({
  id: 'i', course_id: 'c', type: 'assignment', title: 't', due_at: new Date(2026, 10, 6).toISOString(),
  done: false, weight: null, est_hours: null, hours_logged: 0, duration_min: null, topics: null, ...over,
});
const session = (over: Partial<StudySession>): StudySession => ({
  id: 's', exam_id: 'e', topic: 'x', starts_at: new Date(2026, 10, 4, 15).toISOString(),
  duration_minutes: 60, done: false, ...over,
});

test('dashboard splits overdue, due in 7 days, and later', () => {
  const d = buildDashboard([
    item({ id: 'late', due_at: new Date(2026, 10, 3).toISOString() }),
    item({ id: 'soon', due_at: new Date(2026, 10, 10).toISOString() }),
    item({ id: 'far', due_at: new Date(2026, 10, 30).toISOString() }),
    item({ id: 'fin', done: true, due_at: new Date(2026, 10, 3).toISOString() }),
  ], [], now);
  assert.deepEqual(d.overdue.map((i) => i.id), ['late']);
  assert.deepEqual(d.dueSoon.map((i) => i.id), ['soon']);
  assert.equal(d.doneCount, 1);
  assert.equal(d.openCount, 3);
});

test('dashboard workload: this Monday-Sunday week only, remaining never negative', () => {
  const d = buildDashboard([
    item({ est_hours: 5, hours_logged: 2 }),
    item({ est_hours: 1, hours_logged: 4 }),
    item({ est_hours: 9, done: true }),
  ], [
    session({ id: 'a', starts_at: new Date(2026, 10, 2, 9).toISOString(), duration_minutes: 90 }), // Mon
    session({ id: 'b', starts_at: new Date(2026, 10, 8, 20).toISOString(), duration_minutes: 30 }), // Sun
    session({ id: 'c', starts_at: new Date(2026, 10, 9, 9).toISOString(), duration_minutes: 600 }), // next Mon
  ], now);
  assert.equal(d.weekSessionHours, 2);
  assert.equal(d.remainingAssignmentHours, 3);
});

test('dashboard today shows only today sessions, in order', () => {
  const d = buildDashboard([], [
    session({ id: 'late', starts_at: new Date(2026, 10, 4, 18).toISOString() }),
    session({ id: 'early', starts_at: new Date(2026, 10, 4, 9).toISOString() }),
    session({ id: 'tmrw', starts_at: new Date(2026, 10, 5, 9).toISOString() }),
  ], now);
  assert.deepEqual(d.today.map((s) => s.id), ['early', 'late']);
});

const rules = { dayStartHour: 8, dayEndHour: 22, examDueAt: new Date(2026, 10, 20, 9).toISOString() };

test('reschedule accepts a valid slot', () => {
  const r = validateReschedule('2026-11-10 10:00', 60, rules, now);
  assert.equal(r.ok, true);
});

test('reschedule rejects bad format, fake date, past, outside hours, after exam', () => {
  const bad = (s: string, dur = 60) => validateReschedule(s, dur, rules, now);
  assert.equal(bad('tomorrow').ok, false);
  assert.equal(bad('2026-02-31 10:00').ok, false);
  assert.equal(bad('2026-11-01 10:00').ok, false);
  assert.equal(bad('2026-11-10 07:00').ok, false);
  assert.equal(bad('2026-11-10 21:30', 60).ok, false);
  assert.equal(bad('2026-11-20 08:30', 60).ok, false);
});
