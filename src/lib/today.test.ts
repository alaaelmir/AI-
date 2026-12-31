import assert from 'node:assert/strict';
import { test } from 'node:test';
import { studyToday } from './today.ts';
import type { Item, StudySession } from './types';

// Local times on purpose: "today" and "tomorrow" are the student's calendar days.
const now = new Date(2026, 11, 15, 12, 0);
const at = (day: number, hour = 23) => new Date(2026, 11, day, hour, 0).toISOString();

const item = (id: string, due_at: string, over: Partial<Item> = {}): Item => ({
  id, course_id: 'c1', type: 'assignment', title: id, due_at, done: false,
  weight: null, est_hours: null, hours_logged: 0, duration_min: null, topics: null, ...over,
});
const session = (id: string, starts_at: string, over: Partial<StudySession> = {}): StudySession => ({
  id, exam_id: 'exam', topic: id, starts_at, duration_minutes: 60, done: false, ...over,
});
const ids = (items: Item[], sessions: StudySession[] = []) => studyToday(items, sessions, now).map((e) => e.id);

test('lists today\'s sessions, then overdue items, then upcoming ones', () => {
  const items = [item('soon', at(17)), item('late', at(10)), item('exam', at(20), { type: 'exam' })];
  const sessions = [session('pm', at(15, 16)), session('am', at(15, 9))];
  assert.deepEqual(ids(items, sessions), ['am', 'pm', 'late', 'soon', 'exam']);
});

test('skips done work, other days, done exams and dates over 14 days away', () => {
  const items = [item('done', at(16), { done: true }), item('far', at(30)), item('exam', at(20), { type: 'exam', done: true })];
  const sessions = [session('finished', at(15, 9), { done: true }), session('tomorrow', at(16, 9)), session('of-done-exam', at(15, 9))];
  assert.deepEqual(ids(items, sessions), []);
});

test('ranks by due date, weight and remaining hours', () => {
  assert.deepEqual(ids([item('later', at(22)), item('sooner', at(18))]), ['sooner', 'later']);
  assert.deepEqual(ids([item('light', at(18), { weight: 5 }), item('heavy', at(18), { weight: 40 })]), ['heavy', 'light']);
  assert.deepEqual(ids([item('small', at(20), { est_hours: 1 }), item('big', at(20), { est_hours: 12 })]), ['big', 'small']);
  assert.deepEqual(
    ids([item('logged', at(20), { est_hours: 12, hours_logged: 12 }), item('open', at(20), { est_hours: 6 })]),
    ['open', 'logged'],
  );
});

test('counts unfinished study sessions as the hours left for an exam', () => {
  const items = [item('a', at(20), { type: 'exam' }), item('b', at(20), { type: 'exam' })];
  const sessions = [session('s1', at(17), { exam_id: 'b', duration_minutes: 180 })];
  const list = studyToday(items, sessions, now);
  assert.deepEqual(list.map((e) => e.id), ['b', 'a']);
  assert.equal(list[0].reason, 'Exam in 5 days · 3 h of study left');
});

test('says why each entry is listed', () => {
  const reasons = studyToday(
    [
      item('late', at(14), { weight: 20 }),
      item('tonight', at(15)),
      item('next', at(16), { est_hours: 5, hours_logged: 2.5 }),
    ],
    [session('s', at(15, 9), { exam_id: 'none-loaded' }), session('mine', at(15, 10), { exam_id: 'next' })],
    now,
  ).map((e) => e.reason);
  assert.deepEqual(reasons, [
    'Study session today · 60 min',
    'Overdue by 1 day · worth 20%',
    'Due today',
    'Due tomorrow · 2.5 h left',
  ]);
});

test('returns at most five entries', () => {
  assert.equal(ids(Array.from({ length: 9 }, (_, i) => item(`i${i}`, at(16 + i)))).length, 5);
});

test('a pile of overdue items does not hide what is coming', () => {
  const late = Array.from({ length: 6 }, (_, i) => item(`late${i}`, at(14 - i)));
  assert.deepEqual(ids([...late, item('a', at(17)), item('b', at(18)), item('c', at(19))]), ['late0', 'late1', 'a', 'b', 'c']);
  assert.deepEqual(ids([...late, item('a', at(17))]), ['late0', 'late1', 'late2', 'late3', 'a']);
});
