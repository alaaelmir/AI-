import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rulePlan } from './rule-plan.ts';
import { strategyName, type PlanInput } from './strategy.ts';

// Monday 2027-01-04, 07:00 UTC.
const now = new Date('2027-01-04T07:00:00Z');
const input = (over: Partial<PlanInput> = {}): PlanInput => ({
  exams: [{ id: 'a', title: 'Maths', due_at: '2027-01-18T09:00:00Z' }],
  rules: { weeklyHours: 10, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 180 },
  now,
  kept: [],
  owed: null,
  finishedTopics: [],
  topics: '',
  ...over,
});
const sessionsOf = async (i: PlanInput) => {
  const r = await rulePlan(i);
  assert.ok(r.ok, r.ok ? '' : r.error);
  return r.sessions;
};
const day = (s: { starts_at: string }) => s.starts_at.slice(0, 10);

test('a new plan spreads six one-hour sessions over the days before the exam', async () => {
  const s = await sessionsOf(input());
  assert.equal(s.length, 6);
  assert.ok(s.every((x) => x.duration_minutes === 60));
  assert.equal(new Set(s.map(day)).size, 6);
  assert.ok(day(s[5]) >= '2027-01-14', 'reaches the end of the period');
});

test('one exam: the student topics name the sessions, and more than six add sessions', async () => {
  const s = await sessionsOf(input({ topics: 'a, b, c, d, e, f, g, h' }));
  assert.deepEqual(s.map((x) => x.topic).sort(), ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
});

test('the earliest exam gets its time first', async () => {
  const s = await sessionsOf(input({
    exams: [
      { id: 'late', title: 'Late', due_at: '2027-01-18T09:00:00Z' },
      { id: 'soon', title: 'Soon', due_at: '2027-01-05T09:00:00Z' },
    ],
    rules: { weeklyHours: 3, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 180 },
  }));
  const week1 = s.filter((x) => day(x) < '2027-01-11');
  assert.equal(week1.length, 3);
  assert.ok(week1.every((x) => x.exam_id === 'soon'));
  assert.ok(s.some((x) => x.exam_id === 'late'));
});

test('busy times, kept sessions, waking hours and the local timezone are respected', async () => {
  const s = await sessionsOf(input({
    rules: {
      weeklyHours: 10, tzOffsetMinutes: -60, dayStartHour: 8, dayEndHour: 12, maxDayMinutes: 180,
      busy: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start_minute: 8 * 60, end_minute: 10 * 60 })),
    },
    kept: [{ starts_at: '2027-01-05T09:00:00.000Z', duration_minutes: 60 }],
  }));
  // 10:00 local is 09:00 UTC; the kept session pushes that day to 10:00 UTC.
  for (const x of s) assert.match(x.starts_at.slice(11, 16), day(x) === '2027-01-05' ? /^10:00$/ : /^09:00$/);
});

test('rebalance keeps topics and minutes, and splits a session longer than the daily cap', async () => {
  const s = await sessionsOf(input({
    owed: [
      { exam_id: 'a', topic: 'long', duration_minutes: 300 },
      { exam_id: 'a', topic: 'short', duration_minutes: 45 },
    ],
  }));
  assert.equal(s.reduce((n, x) => n + x.duration_minutes, 0), 345);
  assert.ok(s.every((x) => x.duration_minutes <= 180));
  assert.deepEqual([...new Set(s.map((x) => x.topic))].sort(), ['long', 'short']);
});

test('no free time is an error, not an empty or partial rebalance', async () => {
  const due = [{ id: 'a', title: 'Maths', due_at: '2027-01-04T08:30:00Z' }];
  assert.equal((await rulePlan(input({ exams: due }))).ok, false);
  const owed = [{ exam_id: 'a', topic: 't', duration_minutes: 600 }];
  assert.equal((await rulePlan(input({ exams: due, owed }))).ok, false);
});

test('a weekly limit under an hour shortens the session', async () => {
  const s = await sessionsOf(input({
    rules: { weeklyHours: 0.5, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 180 },
  }));
  assert.ok(s.every((x) => x.duration_minutes === 30));
});

test('never more than 60 sessions, even for many exams', async () => {
  const exams = Array.from({ length: 15 }, (_, i) => ({ id: `e${i}`, title: `E${i}`, due_at: '2027-04-01T09:00:00Z' }));
  assert.equal((await sessionsOf(input({ exams }))).length, 60);
});

test('PLAN_STRATEGY: unset is the LLM, a typo is rejected', () => {
  assert.equal(strategyName(undefined), 'llm');
  assert.equal(strategyName(' Rules '), 'rules');
  assert.equal(strategyName('rule'), null);
});

test('a limit too small for any session is an error, not a crash', async () => {
  const rules = { weeklyHours: 0.01, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 180 };
  assert.equal((await rulePlan(input({ rules }))).ok, false);
  assert.equal((await rulePlan(input({ rules, owed: [{ exam_id: 'a', topic: 't', duration_minutes: 60 }] }))).ok, false);
});
