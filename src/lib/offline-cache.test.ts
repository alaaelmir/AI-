import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createOfflineCache } from './offline-cache.ts';

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => { data.set(key, value); },
    removeItem: async (key: string) => { data.delete(key); },
  };
}
const ann = { id: 'a', email: 'ann@example.test' };

test('nothing is saved while no one is signed in', async () => {
  const store = memory();
  await createOfflineCache(store).save({ id: '1', title: 'One' });
  assert.equal(store.data.size, 0);
});

test('a summary and its flashcards saved at the same time are both kept', async () => {
  const cache = createOfflineCache(memory());
  await cache.setUser(ann);
  await Promise.all([
    cache.save({ id: '1', title: 'One', page_count: 2, summary: 's' }),
    cache.save({ id: '1', flashcards: [{ id: 'c', front: 'f', back: 'b' }] }),
  ]);
  const [lecture] = await cache.list();
  assert.equal(lecture.summary, 's');
  assert.equal(lecture.flashcards.length, 1);
});

test('signing out removes everything', async () => {
  const store = memory();
  const cache = createOfflineCache(store);
  await cache.setUser(ann);
  await cache.save({ id: '1', title: 'One' });
  await cache.clear();
  await cache.save({ id: '2', title: 'Late' });
  assert.equal(store.data.size, 0);
});

test('another account never sees the copies', async () => {
  const cache = createOfflineCache(memory());
  await cache.setUser(ann);
  await cache.save({ id: '1', title: 'One' });
  await cache.setUser(ann);
  assert.equal((await cache.list()).length, 1);
  await cache.setUser({ id: 'b', email: 'bo@example.test' });
  assert.deepEqual(await cache.list(), []);
});

test('deleted lectures are dropped and the rest are listed by title', async () => {
  const cache = createOfflineCache(memory());
  await cache.setUser(ann);
  for (const [id, title] of [['1', 'Zed'], ['2', 'Alpha'], ['3', 'Gone']]) await cache.save({ id, title });
  await cache.keepOnly(['1', '2']);
  assert.deepEqual((await cache.list()).map((l) => l.title), ['Alpha', 'Zed']);
});

test('a damaged value reads as empty', async () => {
  const store = memory();
  store.data.set('offline:lectures', '{not json');
  assert.deepEqual(await createOfflineCache(store).list(), []);
});
