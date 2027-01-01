import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeChoice, validateExam, validateShortGrades } from './validate-exam.ts';

const mcq = (n: number) => ({
  kind: 'mcq', prompt: `Choice question ${n}?`, choices: ['A', 'B', 'C', 'D'], answer: 'A', explanation: 'Because A.',
});
const tf = (n: number) => ({
  kind: 'true_false', prompt: `True question ${n}?`, choices: ['True', 'False'], answer: 'True', explanation: 'It is true.',
});
const short = (n: number) => ({
  kind: 'short', prompt: `Short question ${n}?`, choices: [], answer: 'A heap.', explanation: 'Definition.',
});
const exam = (over: Record<string, unknown>[] = []) => ({
  questions: [mcq(1), mcq(2), tf(1), tf(2), short(1), short(2), ...over],
});

test('accepts a mixed exam and trims text', () => {
  const raw = exam();
  raw.questions[0] = { ...mcq(1), prompt: '  Choice question 1?  ' };
  const r = validateExam(raw);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value[0].prompt, 'Choice question 1?');
});

test('rejects a missing kind, a bad answer, and a repaired choice list', () => {
  assert.equal(validateExam({ questions: [mcq(1), mcq(2), mcq(3), mcq(4), tf(1), tf(2)] }).ok, false);
  const bad = exam();
  bad.questions[0] = { ...mcq(1), answer: 'Z' };
  assert.equal(validateExam(bad).ok, false);
  const messy = exam();
  messy.questions[2] = { ...tf(1), choices: ['true', 'false'] };
  assert.equal(validateExam(messy).ok, false);
});

test('short grades must cover each short question once', () => {
  const ok = validateShortGrades({ grades: [{ position: 5, correct: true, feedback: 'Good.' }, { position: 6, correct: false, feedback: 'Missing the tree.' }] }, [5, 6]);
  assert.equal(ok.ok, true);
  assert.equal(validateShortGrades({ grades: [{ position: 5, correct: true, feedback: 'Good.' }] }, [5, 6]).ok, false);
  assert.equal(gradeChoice('True', ' true '), true);
});
