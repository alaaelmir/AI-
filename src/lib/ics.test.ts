import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCalendar, calendarEvents } from './ics.ts';
import type { Course, Item, StudySession } from './types';

const now = new Date('2026-12-15T12:00:00.000Z');
const lines = (start: string, durationMinutes?: number, title = 't') =>
  buildCalendar([{ uid: 'u', title, start, durationMinutes }], now).split('\r\n');

test('a session is written in UTC, whatever offset it was stored with', () => {
  const out = lines('2026-12-20T10:30:00+02:00', 90);
  assert.ok(out.includes('DTSTART:20261220T083000Z'));
  assert.ok(out.includes('DTEND:20261220T100000Z'));
  assert.ok(out.includes('DTSTAMP:20261215T120000Z'));
});

test('a session that crosses midnight ends on the next day', () => {
  assert.ok(lines('2026-12-31T23:30:00Z', 60).includes('DTEND:20270101T003000Z'));
});

test('a deadline is an all-day event on the local date the student picked', () => {
  for (const due of [new Date(2026, 11, 20, 23, 59), new Date(2026, 11, 20, 0, 1)]) {
    const out = lines(due.toISOString());
    assert.ok(out.includes('DTSTART;VALUE=DATE:20261220'));
    assert.ok(!out.some((l) => l.startsWith('DTEND')));
  }
});

test('special characters are escaped', () => {
  assert.ok(lines(now.toISOString(), 30, 'a, b; c\\d\ne').includes('SUMMARY:a\\, b\\; c\\\\d\\ne'));
});

test('long lines are folded at 75 bytes without splitting characters', () => {
  const title = 'é'.repeat(100);
  const text = buildCalendar([{ uid: 'u', title, start: now.toISOString() }], now);
  for (const l of text.split('\r\n')) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  assert.ok(text.replaceAll('\r\n ', '').includes(`SUMMARY:${title}\r\n`));
});

test('calendarEvents keeps only unfinished work on active courses', () => {
  const course = (id: string, archived = false): Course => ({
    id, code: id.toUpperCase(), name: id, archived, professor: null, description: null, semester: null, syllabus: null,
  });
  const item = (id: string, course_id: string, done = false): Item => ({
    id, course_id, type: 'exam', title: id, due_at: now.toISOString(), done,
    weight: null, est_hours: null, hours_logged: 0, duration_min: null, topics: null,
  });
  const session = (id: string, exam_id: string, done = false): StudySession => ({
    id, exam_id, topic: id, starts_at: now.toISOString(), duration_minutes: 60, done,
  });
  const events = calendarEvents(
    [item('open', 'cs'), item('finished', 'cs', true), item('hidden', 'old')],
    [course('cs'), course('old', true)],
    [session('s1', 'open'), session('s2', 'open', true), session('s3', 'hidden')],
    [
      { id: 't1', description: 'slides', due_at: now.toISOString(), status: 'TODO' },
      { id: 't2', description: 'report', due_at: now.toISOString(), status: 'DONE' },
    ],
  );
  assert.deepEqual(events.map((e) => e.uid), ['session-s1', 'item-open', 'task-t1']);
  assert.equal(events[0].title, 'Study: s1 (CS)');
});
