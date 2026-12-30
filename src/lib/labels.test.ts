import assert from 'node:assert/strict';
import { test } from 'node:test';
import { statusLabel } from './labels.ts';

test('known statuses get a readable label', () => {
  assert.equal(statusLabel('PROCESSING'), 'Processing');
  assert.equal(statusLabel('READY'), 'Ready');
  assert.equal(statusLabel('FAILED'), 'Failed');
});

test('an unknown status is capitalised, never shown in raw upper or lower case', () => {
  assert.equal(statusLabel('QUEUED'), 'Queued');
  assert.equal(statusLabel('queued'), 'Queued');
});
