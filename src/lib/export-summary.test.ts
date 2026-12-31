import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summaryExport, summaryFileName } from './export-summary.ts';

test('summary file name uses the document title and a safe extension', () => {
  assert.equal(summaryFileName('Graphs and sorting', 'md'), 'Graphs and sorting.md');
  assert.equal(summaryFileName('Lab 3: notes?.txt', 'txt'), 'Lab 3 notes .txt.txt');
  assert.equal(summaryFileName('   ', 'md'), 'summary.md');
  assert.equal(summaryFileName('a/b\\c', 'md'), 'a b c.md');
});

test('markdown export is a heading plus the summary; text export is plain', () => {
  const md = summaryExport('Lecture 1', '  Dynamic programming.  ', 'md');
  assert.equal(md.name, 'Lecture 1.md');
  assert.equal(md.body, '# Lecture 1\n\nDynamic programming.\n');
  assert.match(md.mime, /markdown/);

  const txt = summaryExport('Lecture 1', 'Dynamic programming.', 'txt');
  assert.equal(txt.name, 'Lecture 1.txt');
  assert.equal(txt.body, 'Lecture 1\n\nDynamic programming.\n');
  assert.match(txt.mime, /plain/);
});
