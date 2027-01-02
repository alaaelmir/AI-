import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerBlocks, spans } from './answer-blocks.ts';

test('answerBlocks reads headings, lists, code and examples in order', () => {
  const answer = '### Singleton\nOne **instance** only.\n- shared\n- global\n1) create\n2. reuse\n```\nclass A {}\n\n  x = 1\n```\nExample: a config object.';
  assert.deepEqual(answerBlocks(answer).map((b) => b.kind), ['heading', 'paragraph', 'item', 'item', 'item', 'item', 'code', 'example']);
  assert.deepEqual(answerBlocks(answer)[4], { kind: 'item', marker: '1.', text: 'create' });
  assert.equal((answerBlocks(answer)[6] as { text: string }).text, 'class A {}\n\n  x = 1');
});

test('answerBlocks keeps every word of plain prose and of an unclosed code block', () => {
  const prose = 'A builder assembles an object step by step. '.repeat(20).trim();
  const parts = answerBlocks(prose);
  assert.ok(parts.length > 1);
  assert.equal(parts.map((b) => (b as { text: string }).text).join(' '), prose);
  assert.deepEqual(answerBlocks('```js\nlet a'), [{ kind: 'code', text: 'let a' }]);
});

test('spans marks bold and code, and leaves other text as written', () => {
  assert.deepEqual(spans('Use **Builder** with `build()` * 2').map((s) => [s.kind, s.text]),
    [['plain', 'Use '], ['bold', 'Builder'], ['plain', ' with '], ['code', 'build()'], ['plain', ' * 2']]);
});
