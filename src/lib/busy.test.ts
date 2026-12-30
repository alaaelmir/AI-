import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createGuard } from './busy.ts';

test('a second call while the first runs is dropped', async () => {
  const run = createGuard();
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  const first = run(async () => { calls++; await gate; return 'a'; });
  const second = run(async () => { calls++; return 'b'; });
  release();
  assert.equal(await first, 'a');
  assert.equal(await second, undefined);
  assert.equal(calls, 1);
});

test('the guard reopens after success and after a throw', async () => {
  const run = createGuard();
  assert.equal(await run(async () => 1), 1);
  await assert.rejects(run(async () => { throw new Error('boom'); }), /boom/);
  assert.equal(await run(async () => 2), 2);
});
