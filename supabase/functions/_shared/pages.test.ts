import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageRows } from './pages.ts';

test('pageRows numbers pages from 1 and keeps blank pages', () => {
  assert.deepEqual(pageRows('d1', ['one', '  ', 'three']), [
    { document_id: 'd1', page_number: 1, text: 'one' },
    { document_id: 'd1', page_number: 2, text: '' },
    { document_id: 'd1', page_number: 3, text: 'three' },
  ]);
});

test('pageRows drops characters Postgres rejects and collapses whitespace', () => {
  const [row] = pageRows('d1', ['  a\u0000b \n\t c \ud800 ']);
  assert.equal(row.text, 'ab c \ufffd');
});
