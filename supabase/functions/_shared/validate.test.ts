import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validatePlan } from './validate.ts';

const now = new Date('2026-11-02T08:00:00Z'); // a Monday
const exams = [{ id: 'e1', due_at: '2026-11-20T09:00:00Z' }];

const ok = { exam_id: 'e1', topic: 'Chapter 1', starts_at: '2026-11-03T10:00:00Z', duration_minutes: 60 };
const plan = (...sessions: object[]) => ({ sessions });

test('accepts a valid plan', () => {
  const r = validatePlan(plan(ok), exams, 5, now);
  assert.equal(r.ok, true);
});

test('rejects non-object, missing or empty sessions', () => {
  for (const raw of [null, 'x', {}, { sessions: [] }, { sessions: 'a' }]) {
    assert.equal(validatePlan(raw, exams, 5, now).ok, false);
  }
});

test('rejects unknown exam_id', () => {
  assert.equal(validatePlan(plan({ ...ok, exam_id: 'zzz' }), exams, 5, now).ok, false);
});

test('rejects session after the exam date (FR-2.4)', () => {
  const late = { ...ok, starts_at: '2026-11-20T08:30:00Z', duration_minutes: 60 }; // ends 09:30 > 09:00
  assert.equal(validatePlan(plan(late), exams, 5, now).ok, false);
});

test('accepts a session ending exactly at the exam time', () => {
  const edge = { ...ok, starts_at: '2026-11-20T08:00:00Z', duration_minutes: 60 };
  assert.equal(validatePlan(plan(edge), exams, 5, now).ok, true);
});

test('rejects sessions in the past', () => {
  assert.equal(validatePlan(plan({ ...ok, starts_at: '2026-11-01T10:00:00Z' }), exams, 5, now).ok, false);
});

test('rejects bad duration and bad dates', () => {
  for (const bad of [{ duration_minutes: 4 }, { duration_minutes: 481 }, { duration_minutes: 30.5 },
    { duration_minutes: '60' }, { starts_at: 'not a date' }, { starts_at: 5 }, { topic: '  ' }]) {
    assert.equal(validatePlan(plan({ ...ok, ...bad }), exams, 5, now).ok, false);
  }
});

test('rejects a week over the weekly hours cap', () => {
  const a = { ...ok, starts_at: '2026-11-03T10:00:00Z', duration_minutes: 120 };
  const b = { ...ok, starts_at: '2026-11-04T10:00:00Z', duration_minutes: 120 };
  assert.equal(validatePlan(plan(a, b), exams, 3, now).ok, false); // 4h > 3h
  assert.equal(validatePlan(plan(a, b), exams, 4, now).ok, true); // exactly 4h
});

test('weekly cap is per week, not total', () => {
  const wk1 = { ...ok, starts_at: '2026-11-03T10:00:00Z', duration_minutes: 120 };
  const wk2 = { ...ok, starts_at: '2026-11-10T10:00:00Z', duration_minutes: 120 };
  assert.equal(validatePlan(plan(wk1, wk2), exams, 2, now).ok, true);
});

test('Sunday and next Monday fall in different weeks', () => {
  const sun = { ...ok, starts_at: '2026-11-08T10:00:00Z', duration_minutes: 120 };
  const mon = { ...ok, starts_at: '2026-11-09T10:00:00Z', duration_minutes: 120 };
  assert.equal(validatePlan(plan(sun, mon), exams, 2, now).ok, true);
});

test('rejects more than 60 sessions', () => {
  const many = Array.from({ length: 61 }, () => ok);
  assert.equal(validatePlan(plan(...many), exams, 1000, now).ok, false);
});
