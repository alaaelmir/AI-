import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avatarPath, avatarType, validateAvatar } from './avatar.ts';

test('avatarType follows the extension', () => {
  assert.equal(avatarType('me.JPG'), 'image/jpeg');
  assert.equal(avatarType('me.png'), 'image/png');
  assert.equal(avatarType('me.webp'), 'image/webp');
  assert.equal(avatarType('me.gif'), null);
});

test('validateAvatar checks type, empty files and the 2 MB limit', () => {
  assert.equal(validateAvatar('me.jpg', 1200), null);
  assert.equal(validateAvatar('me.gif', 1200), 'Use a jpg, png or webp image.');
  assert.equal(validateAvatar('me.png', 0), 'The file is empty.');
  assert.equal(validateAvatar('me.webp', 2 * 1024 * 1024 + 1), 'The image is larger than 2 MB.');
});

test('avatarPath stays in the owner folder', () => {
  assert.equal(avatarPath('user-1'), 'user-1/avatar');
});
