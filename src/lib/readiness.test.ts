import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readiness } from './readiness.ts';

const exam = { id: 'e', course_id: 'c' };
const session = (done: boolean, duration_minutes = 60, exam_id = 'e') => ({ exam_id, duration_minutes, done });
const lectures = [{ id: 'l1', course_id: 'c' }];
const attempt = (score: number, document_id = 'l1', created_at = '2027-01-01T00:00:00Z') =>
  ({ document_id, score, total: 5, created_at });
const half = [session(true), session(true, 30), session(false, 90)];

test('weighs study 60% and quizzes 40%', () => {
  assert.deepEqual(readiness(exam, half, lectures, [attempt(4)]), { enough: true, score: 62, study: 50, quizzes: 80 });
});

test('study is counted in minutes, and only for this exam', () => {
  const r = readiness(exam, [session(true, 120), session(false), session(false), session(true, 600, 'other')],
    lectures, [attempt(0)]);
  assert.equal(r.enough && r.study, 50);
});

test('only the latest attempt counts', () => {
  const r = readiness(exam, half, lectures, [
    attempt(1, 'l1', '2027-01-02T00:00:00Z'),
    attempt(5, 'l1', '2027-01-01T00:00:00Z'),
  ]);
  assert.equal(r.enough && r.quizzes, 20);
});

test('a quiz not taken counts as 0, and other courses are ignored', () => {
  const more = [...lectures, { id: 'l2', course_id: 'c' }, { id: 'x', course_id: 'other' }];
  const r = readiness(exam, half, more, [attempt(5), attempt(0, 'x')]);
  assert.equal(r.enough && r.quizzes, 50);
});

test('says what is missing when there is not enough data', () => {
  assert.deepEqual(readiness(exam, half.slice(0, 2), lectures, []), {
    enough: false,
    missing: ['at least 3 planned study sessions', 'a quiz taken on a lecture of this course'],
  });
  assert.deepEqual(readiness(exam, half, [], [attempt(5)]),
    { enough: false, missing: ['a quiz taken on a lecture of this course'] });
});
