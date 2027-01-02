import assert from 'node:assert/strict';
import { test } from 'node:test';
import { printHtml } from './export-summary.ts';
import { findConcept, isDefinition, segments, summarySections } from './summary-text.ts';

const text = 'The lecture covers upkeep of software. Technical debt refers to work put off. A legacy system is old. Overall, plan early.';

test('sections keep every word, in order', () => {
  const s = summarySections(text);
  assert.deepEqual(s.map((x) => x.id), ['overview', 'points', 'takeaway']);
  assert.equal(s.flatMap((x) => x.sentences).join(' '), text);
});

test('only a sentence that says it defines is a definition', () => {
  assert.ok(isDefinition('Technical debt refers to work put off.'));
  assert.ok(!isDefinition('A legacy system is old.'));
});

test('concepts are found whole, singular or plural, and never inside another word', () => {
  assert.deepEqual(findConcept(summarySections(text), 'Legacy Systems'), { section: 'points', index: 1 });
  assert.equal(findConcept(summarySections(text), 'Debugging'), null);
  assert.deepEqual(segments('Systematic `a+b` systems.', ['System']).map((p) => [p.kind, p.text]),
    [['plain', 'Systematic '], ['code', 'a+b'], ['plain', ' '], ['concept', 'systems'], ['plain', '.']]);
});

test('the printable page escapes the title and the summary', () => {
  const html = printHtml('<img src=x>', 'a < b & "c"\n\nsecond', false);
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('a &lt; b &amp; &quot;c&quot;'));
  assert.ok(html.includes('<p>second</p>'));
});
