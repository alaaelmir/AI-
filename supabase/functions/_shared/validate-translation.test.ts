import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isLanguage, validateTranslation } from './validate-translation.ts';

const source = 'A heap keeps the largest key at the root.';
const french = 'Un tas garde la plus grande clé à la racine.';
const arabic = 'تحتفظ الكومة بأكبر مفتاح في الجذر.';

test('accepts a translation and trims it', () => {
  assert.equal(validateTranslation({ translation: ` ${french} ` }, source, 'fr'), french);
  assert.equal(validateTranslation({ translation: arabic }, source, 'ar'), arabic);
});

test('rejects bad shapes, empty, oversized and untranslated replies', () => {
  for (const raw of [null, 'text', {}, { translation: 5 }, { translation: '  ' }, { translation: 'x'.repeat(9001) }, { translation: source }]) {
    assert.equal(validateTranslation(raw, source, 'fr'), null, JSON.stringify(raw)?.slice(0, 40));
  }
});

test('an Arabic translation must be mostly Arabic script', () => {
  assert.equal(validateTranslation({ translation: french }, source, 'ar'), null);
  assert.equal(validateTranslation({ translation: `The heap (كومة) keeps the largest key.` }, source, 'ar'), null);
  assert.equal(validateTranslation({ translation: `${arabic} (heap sort)` }, source, 'ar') !== null, true);
});

test('only the offered languages', () => {
  assert.equal(isLanguage('fr') && isLanguage('ar'), true);
  for (const x of ['en', 'de', '', 'toString', 5, undefined]) assert.equal(isLanguage(x), false);
});
