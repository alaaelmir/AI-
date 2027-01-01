import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildMessages, chunk, deadTokens } from './push.ts';

const tokens = [{ user_id: 'a', token: 't1' }, { user_id: 'a', token: 't2' }, { user_id: 'b', token: 't3' }];

test('buildMessages sends each notification to every phone of its owner only', () => {
  const messages = buildMessages([{ user_id: 'a', type: 'EXAM_SOON' }], tokens);
  assert.deepEqual(messages.map((m) => m.to), ['t1', 't2']);
  assert.equal(messages[0].body, 'An exam is coming up');
});

test('buildMessages has a generic text for an unknown type', () => {
  assert.equal(buildMessages([{ user_id: 'b', type: 'NEW' }], tokens)[0].body, 'You have a new reminder');
});

test('chunk splits into requests of at most the size', () => {
  assert.deepEqual(chunk([1, 2, 3], 2), [[1, 2], [3]]);
  assert.deepEqual(chunk([]), []);
});

test('deadTokens picks the phones Expo no longer knows', () => {
  const messages = buildMessages([{ user_id: 'a', type: 'BEHIND' }], tokens);
  const tickets = [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }];
  assert.deepEqual(deadTokens(messages, tickets), ['t2']);
  assert.deepEqual(deadTokens(messages, null), []);
});
