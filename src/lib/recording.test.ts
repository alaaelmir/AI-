import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioType, clock, MAX_AUDIO_BYTES, recordingExtension, validateAudio } from './recording.ts';

test('audioType follows the extension, not the reported type', () => {
  assert.equal(audioType('Lecture 1.M4A'), 'audio/mp4');
  assert.equal(audioType('a.mp3'), 'audio/mpeg');
  assert.equal(audioType('a.pdf'), null);
  assert.equal(audioType('noextension'), null);
});

test('validateAudio checks type, size and length', () => {
  assert.equal(validateAudio('a.webm', 100, 60), null);
  assert.equal(validateAudio('a.webm', 100, Infinity), null);
  assert.match(validateAudio('a.txt', 100)!, /audio file/);
  assert.match(validateAudio('a.wav', 0)!, /empty/);
  assert.match(validateAudio('a.wav', MAX_AUDIO_BYTES + 1)!, /25 MB/);
  assert.match(validateAudio('a.wav', 100, 3600)!, /30 minutes/);
});

test('recording names and times', () => {
  assert.equal(recordingExtension('audio/mp4;codecs=mp4a'), 'mp4');
  assert.equal(recordingExtension('audio/webm;codecs=opus'), 'webm');
  assert.equal(clock(65), '1:05');
});
