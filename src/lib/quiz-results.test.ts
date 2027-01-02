import assert from 'node:assert/strict';
import { test } from 'node:test';
import { missedTopics, performanceMessage } from './quiz.ts';

const q = (topic?: string) => ({ question: 'q', options: ['a', 'b'], correct_index: 0, topic });

test('missedTopics counts only the given questions and skips untagged ones', () => {
  const quiz = [q('Debt'), q('debt'), q('Types'), q()];
  assert.deepEqual(missedTopics(quiz, [1, 0, 0, 1], [0, 1, 2, 3]), [{ topic: 'Debt', missed: 1, total: 2 }]);
  assert.deepEqual(missedTopics(quiz, [1, 0, 0, 1], [1, 2]), []);
});

test('performanceMessage follows the score', () => {
  assert.match(performanceMessage(100), /Everything right/);
  assert.match(performanceMessage(80), /Great/);
  assert.match(performanceMessage(50), /Good/);
  assert.match(performanceMessage(20), /Keep going/);
});
