import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gradeNeed } from './grade.ts';

test('weights that do not total 100 still use their own total', () => {
  const result = gradeNeed(
    [
      { weight: 40, grade: 90 },
      { weight: 30, grade: 70 },
      { weight: 20, grade: null },
    ],
    80,
  );
  assert.equal(result.kind, 'needed');
  if (result.kind === 'needed') {
    assert.ok(Math.abs(result.needed - 75) < 0.01);
    assert.ok(Math.abs(result.current - (57 / 70) * 100) < 0.01);
  }
});

test('already meeting the target, impossible, and nothing weighted', () => {
  assert.equal(gradeNeed([{ weight: 50, grade: 90 }, { weight: 50, grade: null }], 40).kind, 'met');
  assert.equal(gradeNeed([{ weight: 80, grade: 50 }, { weight: 20, grade: null }], 90).kind, 'impossible');
  assert.equal(gradeNeed([{ weight: null, grade: 90 }, { weight: 0, grade: 80 }], 70).kind, 'empty');
});

test('with no grades yet, the target is what is needed on the weighted work', () => {
  const result = gradeNeed([{ weight: 40, grade: null }, { weight: 20, grade: null }], 70);
  assert.equal(result.kind, 'needed');
  if (result.kind === 'needed') {
    assert.equal(result.current, 0);
    assert.ok(Math.abs(result.needed - 70) < 0.01);
  }
});
