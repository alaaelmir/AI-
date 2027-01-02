import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterLectures } from './lectures.ts';

const now = new Date('2027-01-10T12:00:00Z').getTime();
const courses = [{ id: 'a', code: 'CS 488', name: 'Software Engineering' }, { id: 'b', code: 'CS 201', name: 'Databases' }];
const docs = [
  { title: 'Design-Patterns.pdf', course_id: 'a', created_at: '2027-01-09T12:00:00Z' },
  { title: 'Normal-Forms.pdf', course_id: 'b', created_at: '2027-01-05T12:00:00Z' },
  { title: 'Testing.pdf', course_id: 'a', created_at: '2026-12-01T12:00:00Z' },
];
const titles = (query: string, filter: 'all' | 'recent' | 'course' = 'all', courseId: string | null = null) =>
  filterLectures(docs, courses, { query, filter, courseId, now }).map((d) => d.title);

test('search matches the file name, the course code and the course name', () => {
  assert.deepEqual(titles('normal'), ['Normal-Forms.pdf']);
  assert.deepEqual(titles('cs 488'), ['Design-Patterns.pdf', 'Testing.pdf']);
  assert.deepEqual(titles('databases'), ['Normal-Forms.pdf']);
  assert.deepEqual(titles('software testing'), ['Testing.pdf']);
  assert.deepEqual(titles('nothing'), []);
  assert.equal(titles('  ').length, 3);
});

test('search ignores case, extra spaces and separators', () => {
  assert.deepEqual(titles('   NORMAL   '), ['Normal-Forms.pdf']);
  assert.deepEqual(titles('cs201'), ['Normal-Forms.pdf']);
  assert.deepEqual(titles('normalforms'), ['Normal-Forms.pdf']);
  assert.deepEqual(titles('design patterns'), ['Design-Patterns.pdf']);
});

test('search works together with the filters', () => {
  assert.deepEqual(titles('cs 488', 'recent'), ['Design-Patterns.pdf']);
  assert.deepEqual(titles('testing', 'course', 'a'), ['Testing.pdf']);
  assert.deepEqual(titles('normal', 'course', 'a'), []);
});

test('recently uploaded keeps the last seven days', () => {
  assert.deepEqual(titles('', 'recent'), ['Design-Patterns.pdf', 'Normal-Forms.pdf']);
});

test('by course groups the lectures, or shows one course', () => {
  assert.deepEqual(titles('', 'course'), ['Normal-Forms.pdf', 'Design-Patterns.pdf', 'Testing.pdf']);
  assert.deepEqual(titles('', 'course', 'a'), ['Design-Patterns.pdf', 'Testing.pdf']);
});
