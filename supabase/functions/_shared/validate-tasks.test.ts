import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateTasks } from './validate-tasks.ts';

const rules = { from: '2027-01-02', to: '2027-01-20', members: 3 };
const task = (over: Record<string, unknown> = {}) => ({ description: 'Write the introduction', due_date: '2027-01-10', member: 1, ...over });
const many = (n: number) => ({ tasks: Array.from({ length: n }, (_, i) => task({ description: `Task ${i}`, member: (i % 3) + 1 })) });

test('accepts 2 to 10 tasks inside the dates and members', () => {
  const r = validateTasks({ tasks: [task({ description: '  Draft  ', due_date: '2027-01-02' }), task({ due_date: '2027-01-20', member: 3 })] }, rules);
  assert.deepEqual(r?.[0], { description: 'Draft', due_date: '2027-01-02', member: 1 });
  assert.equal(validateTasks(many(10), rules)?.length, 10);
});

test('rejects the whole set for any bad task', () => {
  for (const bad of [
    { description: '' }, { description: 'x'.repeat(201) }, { due_date: '2027-01-01' }, { due_date: '2027-01-21' },
    { due_date: '2027-13-01' }, { due_date: '2027-01-10T00:00:00Z' }, { member: 0 }, { member: 4 }, { member: 1.5 }, { member: '1' },
  ]) assert.equal(validateTasks({ tasks: [task(), task(bad)] }, rules), null, JSON.stringify(bad));
  for (const raw of [null, {}, { tasks: 'x' }, many(1), many(11)]) assert.equal(validateTasks(raw, rules), null);
});
