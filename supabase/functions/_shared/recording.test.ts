import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_SECONDS, readTranscript, sampleParts, splitTranscript } from './recording.ts';

test('splitTranscript keeps every word and cuts at sentence ends', () => {
  const text = 'One two three. Four five six. Seven eight nine.';
  const parts = splitTranscript(text, 20);
  assert.deepEqual(parts, ['One two three.', 'Four five six.', 'Seven eight nine.']);
});

test('splitTranscript cuts text without sentences or spaces', () => {
  assert.deepEqual(splitTranscript('aaaa bbbb cccc', 9), ['aaaa bbbb', 'cccc']);
  assert.deepEqual(splitTranscript('abcdefgh', 3), ['abc', 'def', 'gh']);
  assert.deepEqual(splitTranscript('  \n ', 10), []);
});

test('sampleParts keeps a short transcript whole', () => {
  assert.deepEqual(sampleParts(['ab', 'cd'], 100), { text: 'ab\ncd', sampled: false });
});

test('sampleParts takes from every part and stays within the limit', () => {
  const { text, sampled } = sampleParts(['a'.repeat(50), 'b'.repeat(50), 'c'.repeat(50)], 30);
  assert.equal(sampled, true);
  assert.ok(text.length <= 30);
  assert.ok(text.includes('a') && text.includes('b') && text.includes('c'));
});

test('readTranscript rejects a missing text and a too long recording', () => {
  assert.deepEqual(readTranscript({ text: 'hi', duration: 10 }), { text: 'hi' });
  assert.ok('error' in readTranscript({ duration: 10 }));
  assert.ok('error' in readTranscript(null));
  assert.ok('error' in readTranscript({ text: 'hi', duration: MAX_SECONDS + 120 }));
});
