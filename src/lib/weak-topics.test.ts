import assert from 'node:assert/strict';
import { test } from 'node:test';
import { weakTopics } from './weak-topics.ts';

const q = (topic?: string) => ({ question: 'q', options: ['a', 'b', 'c', 'd'], correct_index: 0, ...(topic ? { topic } : {}) });
const doc = (id: string, ...topics: (string | undefined)[]) => ({ id, title: `Lecture ${id}`, quiz: topics.map(q) });
const attempt = (document_id: string, answers: unknown, created_at = '2027-01-01T00:00:00Z') => ({ document_id, answers, created_at });

test('a topic below 60% over at least 3 answers is weak, with the lecture to revise', () => {
  const r = weakTopics([doc('1', 'Joins', 'Joins', 'Joins')], [attempt('1', [0, 1, 1])]);
  assert.deepEqual(r, [{ topic: 'Joins', correct: 1, total: 3, lectures: [{ id: '1', title: 'Lecture 1' }] }]);
});

test('too few answers, or 60% and above, is not weak', () => {
  assert.deepEqual(weakTopics([doc('1', 'Joins', 'Joins')], [attempt('1', [1, 1])]), []);
  assert.deepEqual(weakTopics([doc('1', 'A', 'A', 'A', 'A', 'A')], [attempt('1', [0, 0, 0, 1, 1])]), []);
});

test('only the latest attempt of each lecture counts, in any order', () => {
  const docs = [doc('1', 'Joins', 'Joins', 'Joins')];
  const old = attempt('1', [1, 1, 1], '2027-01-01T00:00:00Z');
  const recent = attempt('1', [0, 0, 0], '2027-01-02T00:00:00Z');
  assert.deepEqual(weakTopics(docs, [old, recent]), []);
  assert.deepEqual(weakTopics(docs, [recent, old]), []);
});

test('adds up a topic across lectures whatever its case, worst topic first', () => {
  const r = weakTopics(
    [doc('1', 'Joins', 'Keys', 'Keys', 'Keys'), doc('2', ' joins ', 'JOINS')],
    [attempt('1', [1, 0, 1, 1]), attempt('2', [0, null])],
  );
  assert.deepEqual(r.map((t) => [t.topic, t.correct, t.total]), [['Joins', 1, 3], ['Keys', 1, 3]]);
  assert.deepEqual(r[0].lectures.map((l) => l.id), ['1', '2']);
});

test('ignores quizzes without topics, missing quizzes and unreadable answers', () => {
  const docs = [doc('1', undefined, undefined, undefined), { id: '2', title: 'x', quiz: null }, doc('3', 'A', 'A', 'A')];
  assert.deepEqual(weakTopics(docs, [attempt('1', [1, 1, 1]), attempt('2', [1]), attempt('3', 'nope')]), []);
});
