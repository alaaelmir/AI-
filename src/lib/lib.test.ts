import assert from 'node:assert/strict';
import { test } from 'node:test';
import { card, CHIP_TONES, chipTone, coral, courseMark, cream, firstName, green, greetingFor, initials, muted, teal } from './design.ts';
import { buildDashboard } from './dashboard.ts';
import { dayKey, groupByDay, monthGrid, shiftMonth } from './calendar.ts';
import { isOverdueSession, nextUnfinishedSession, planDayTitle, planProgress, replaceConfirmText, sessionsToReplace, todaySectionIndex } from './plan.ts';
import { validateReschedule } from './reschedule.ts';
import type { Course, Item, StudySession } from './types.ts';
import { openUpcoming } from './upcoming.ts';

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

test('generate counts only unfinished sessions of the selected exams', () => {
  const rows = [
    session({ id: 'keep-done', exam_id: 'e1', done: true }),
    session({ id: 'replace', exam_id: 'e1', done: false }),
    session({ id: 'other-exam', exam_id: 'e2', done: false }),
  ];
  assert.deepEqual(sessionsToReplace(rows, ['e1']).map((s) => s.id), ['replace']);
  assert.equal(sessionsToReplace(rows, ['e1', 'e2']).length, 2);
  assert.equal(sessionsToReplace(rows, []).length, 0);
});

test('replace confirmation names the unfinished session count', () => {
  assert.match(replaceConfirmText(1), /1 unfinished session/);
  assert.match(replaceConfirmText(3), /3 unfinished sessions/);
});

test('up next is the earliest unfinished session, or none when all are done', () => {
  const rows = [
    session({ id: 'done', starts_at: new Date(2026, 10, 4, 9).toISOString(), done: true }),
    session({ id: 'later', starts_at: new Date(2026, 10, 5, 9).toISOString(), done: false }),
    session({ id: 'next', starts_at: new Date(2026, 10, 4, 15).toISOString(), done: false }),
  ];
  assert.equal(nextUnfinishedSession(rows)?.id, 'next');
  assert.equal(nextUnfinishedSession(rows.map((s) => ({ ...s, done: true }))), null);
});

test('today section index matches the plan day title', () => {
  const today = planDayTitle(now.toISOString());
  assert.equal(todaySectionIndex(['Monday', today, 'Wednesday'], today), 1);
  assert.equal(todaySectionIndex(['Monday'], today), -1);
});

test('plan progress counts done sessions and stays 0% with none', () => {
  assert.deepEqual(planProgress([]), { done: 0, total: 0, pct: 0 });
  assert.deepEqual(planProgress([{ done: true }, { done: false }, { done: true }]), { done: 2, total: 3, pct: 67 });
});

test('only an unfinished session that already started is overdue', () => {
  const now = Date.parse('2027-01-01T12:00:00Z');
  assert.equal(isOverdueSession({ done: false, starts_at: '2027-01-01T11:00:00Z' }, now), true);
  assert.equal(isOverdueSession({ done: true, starts_at: '2027-01-01T11:00:00Z' }, now), false);
  assert.equal(isOverdueSession({ done: false, starts_at: '2027-01-01T13:00:00Z' }, now), false);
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

import { isStale, scoreQuiz, validateUpload } from './quiz.ts';

test('scoreQuiz counts only matching answers, unanswered is wrong', () => {
  const quiz = [0, 1, 2].map((c) => ({ question: 'q', options: ['a', 'b', 'c', 'd'], correct_index: c }));
  assert.equal(scoreQuiz(quiz, [0, 1, 2]), 3);
  assert.equal(scoreQuiz(quiz, [0, 0, null]), 1);
  assert.equal(scoreQuiz(quiz, []), 0);
});

test('isStale: only PROCESSING past 5 minutes, falling back to created_at', () => {
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  assert.equal(isStale('PROCESSING', ago(1), ago(10), now), false);
  assert.equal(isStale('PROCESSING', ago(6), ago(10), now), true);
  assert.equal(isStale('PROCESSING', null, ago(6), now), true);
  assert.equal(isStale('READY', ago(60), ago(60), now), false);
  assert.equal(isStale('FAILED', ago(60), ago(60), now), false);
});

test('validateUpload: supported types by extension or mime, size limit, empty', () => {
  assert.equal(validateUpload('a.pdf', 'application/pdf', 1000), null);
  assert.equal(validateUpload('A.PDF', undefined, 1000), null);
  assert.notEqual(validateUpload('a.pdf', 'application/pdf', 25 * 1024 * 1024 + 1), null);
  assert.equal(validateUpload('a.pdf', 'application/pdf', 20 * 1024 * 1024), null);
  for (const n of ['a.docx', 'a.doc', 'a.pptx', 'a.ppt', 'a.txt', 'a.md']) assert.equal(validateUpload(n, undefined, 1000), null);
  assert.notEqual(validateUpload('a.png', 'image/png', 1000), null);
  assert.notEqual(validateUpload('a.pdf', 'application/pdf', 0), null);
  assert.equal(validateUpload('a.pdf', 'application/pdf', undefined), null);
});

import { memberWork, canCreateTasks, displayName, memberError, progress } from './projects.ts';

test('progress: done over total, 0% with no tasks, rounds', () => {
  assert.deepEqual(progress([]), { done: 0, total: 0, pct: 0 });
  assert.deepEqual(progress([{ status: 'DONE' }, { status: 'TODO' }, { status: 'IN_PROGRESS' }]), { done: 1, total: 3, pct: 33 });
  assert.equal(progress([{ status: 'DONE' }, { status: 'DONE' }]).pct, 100);
});

test('tasks need two members', () => {
  assert.equal(canCreateTasks(1), false);
  assert.equal(canCreateTasks(2), true);
});

test('greeting and name follow the clock and the profile', () => {
  assert.equal(greetingFor(new Date(2026, 10, 1, 9)), 'Good Morning');
  assert.equal(greetingFor(new Date(2026, 10, 1, 13)), 'Good Afternoon');
  assert.equal(greetingFor(new Date(2026, 10, 1, 19)), 'Good Evening');
  assert.equal(firstName('Khadija Neji', 'k@x.io'), 'Khadija');
  assert.equal(firstName('  ', 'khadija.naji@gmail.com'), 'Khadija');
  assert.equal(initials('Khadija Neji', 'k@x.io'), 'KN');
  assert.equal(courseMark('Algorithms [demo]', 'CS 301'), 'A');
  assert.equal(chipTone(0).bg, chipTone(5).bg);
});

test('displayName falls back to email; memberError maps known codes', () => {
  assert.equal(displayName({ name: ' Sam ', email: 's@x.io' }), ' Sam '.trim());
  assert.equal(displayName({ name: '  ', email: 's@x.io' }), 's@x.io');
  assert.equal(displayName(undefined), 'Unknown');
  assert.match(memberError('UserNotFound'), /No registered user/);
  assert.match(memberError('NotOwner'), /Only the project owner/);
  assert.equal(memberError('boom'), 'boom');
});

test('monthGrid starts Monday and holds the whole month', () => {
  const nov = monthGrid(2026, 10); // Nov 2026 starts on a Sunday
  assert.equal(nov.length, 42);
  assert.equal(nov.slice(0, 6).every((c) => c === null), true);
  assert.equal(nov[6]?.getDate(), 1);
  assert.equal(nov.filter(Boolean).length, 30);
  assert.equal(monthGrid(2028, 1).filter(Boolean).length, 29); // leap February
});

test('groupByDay buckets by local day and sorts by time', () => {
  const late = new Date(2026, 10, 25, 23, 59).toISOString();
  const early = new Date(2026, 10, 25, 8, 0).toISOString();
  const next = new Date(2026, 10, 26, 0, 1).toISOString();
  const e = (key: string, at: string) => ({ key, kind: 'exam' as const, title: key, detail: '', at, done: false });
  const map = groupByDay([e('late', late), e('next', next), e('early', early)]);
  assert.deepEqual(map.get('2026-11-25')?.map((x) => x.key), ['early', 'late']);
  assert.deepEqual(map.get('2026-11-26')?.map((x) => x.key), ['next']);
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('shiftMonth wraps across years', () => {
  assert.deepEqual(shiftMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftMonth(2026, 0, -1), { year: 2025, month: 11 });
});

// WCAG 2.1 contrast ratio between two #rrggbb colours.
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('upcoming lists open items on active courses, soonest due first', () => {
  const course = (over: Partial<Course>): Course => ({
    id: 'c', code: 'CS', name: 'n', archived: false, professor: null, description: null, ...over,
  });
  const listed = openUpcoming([
    item({ id: 'later', course_id: 'live', due_at: '2026-12-20T00:00:00.000Z' }),
    item({ id: 'done', course_id: 'live', done: true, due_at: '2026-12-01T00:00:00.000Z' }),
    item({ id: 'soon', course_id: 'live', due_at: '2026-12-10T00:00:00.000Z' }),
    item({ id: 'archived', course_id: 'old', due_at: '2026-12-02T00:00:00.000Z' }),
    item({ id: 'missing', course_id: 'gone', due_at: '2026-12-03T00:00:00.000Z' }),
  ], [
    course({ id: 'live' }),
    course({ id: 'old', archived: true }),
  ]);
  assert.deepEqual(listed.map((i) => i.id), ['soon', 'later']);
});

test('text colours reach WCAG AA 4.5:1 on the surfaces they sit on', () => {
  const surfaces = [card, cream, '#fff4f0'];
  for (const text of [muted, coral, green, teal]) {
    for (const bg of surfaces) assert.ok(contrast(text, bg) >= 4.5, `${text} on ${bg}`);
  }
  assert.ok(contrast('#ffffff', coral) >= 4.5, 'white on coral button');
  for (const { bg, fg } of CHIP_TONES) {
    assert.ok(contrast(fg, bg) >= 4.5, `chip ${fg} on ${bg}`);
    assert.ok(contrast(fg, card) >= 4.5, `chip ${fg} on white`);
    assert.ok(contrast('#ffffff', fg) >= 4.5, `white on selected chip ${fg}`);
  }
});

test('memberWork counts done, open and overdue tasks per member', () => {
  const now = new Date('2027-01-10T12:00:00Z');
  const t = (assignee_id: string | null, status: 'TODO' | 'DONE', due_at: string) => ({ assignee_id, status, due_at });
  const work = memberWork([
    t('a', 'DONE', '2027-01-01T00:00:00Z'), t('a', 'TODO', '2027-01-09T00:00:00Z'),
    t('a', 'TODO', '2027-01-20T00:00:00Z'), t(null, 'TODO', '2027-01-01T00:00:00Z'),
  ], ['a', 'b'], now);
  assert.deepEqual(work, { a: { done: 1, open: 2, overdue: 1 }, b: { done: 0, open: 0, overdue: 0 } });
});
