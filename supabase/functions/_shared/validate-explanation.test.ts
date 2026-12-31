import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateExplanation } from './validate-explanation.ts';

const good = 'A heap keeps the largest key at the root, so removing it takes logarithmic time.';

test('accepts an explanation and trims it', () => {
  assert.deepEqual(validateExplanation({ explanation: `  ${good} ` }), good);
});

test('rejects anything else', () => {
  for (const raw of [null, 'text', {}, { explanation: 5 }, { explanation: 'short' }, { explanation: 'x'.repeat(801) }]) {
    assert.equal(validateExplanation(raw), null);
  }
});
