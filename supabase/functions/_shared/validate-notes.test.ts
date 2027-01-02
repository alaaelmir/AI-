import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateNotes } from './validate-notes.ts';

const example = { title: ' Database connection ', text: 'A Singleton shares one connection across the whole program.' };
const definition = { term: 'Singleton', meaning: 'A class with exactly one instance.' };
const good = { examples: [example], definitions: [definition] };

test('accepts and trims, and accepts a lecture with neither', () => {
  assert.equal(validateNotes(good)?.examples[0].title, 'Database connection');
  assert.deepEqual(validateNotes({ examples: [], definitions: [] }), { examples: [], definitions: [] });
});

test('rejects bad shapes, oversize lists and repeats', () => {
  for (const raw of [
    null, {}, { examples: [] }, { ...good, examples: 'none' }, { ...good, examples: [null] },
    { ...good, examples: [{ title: 'x', text: 'too short' }] }, { ...good, definitions: [{ term: 'A', meaning: 'b' }] },
    { ...good, examples: Array(6).fill(example) }, { ...good, examples: [example, { ...example, title: 'Other' }] },
    { ...good, definitions: [definition, { ...definition, term: 'singleton' }] },
  ]) assert.equal(validateNotes(raw), null, JSON.stringify(raw)?.slice(0, 80));
});
