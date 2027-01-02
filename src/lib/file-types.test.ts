import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileType, unitCount } from './file-types.ts';

test('fileType goes by extension, then by MIME type', () => {
  assert.equal(fileType('Week 1.PPTX'), 'pptx');
  assert.equal(fileType('u/123-abc.md'), 'md');
  assert.equal(fileType('scan', 'application/pdf'), 'pdf');
  assert.equal(fileType('photo.png', 'application/pdf'), null);
  assert.equal(fileType('notes'), null);
});

test('unitCount names what the file is made of', () => {
  assert.equal(unitCount('a.pdf', 41), '41 pages');
  assert.equal(unitCount('a.ppt', 1), '1 slide');
  assert.equal(unitCount('a.docx', 3), '3 sections');
});
