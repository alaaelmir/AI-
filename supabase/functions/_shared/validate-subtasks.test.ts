import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateSubtasks } from './validate-subtasks.ts';

const steps = (over: Record<string, unknown>[] = []) => ({
  steps: [
    { title: 'Outline', due_date: '2027-01-20' },
    { title: 'Draft', due_date: '2027-01-25' },
    ...over,
  ],
});

test('accepts steps on or before the assignment day', () => {
  const r = validateSubtasks(steps([{ title: 'Submit', due_date: '2027-02-01' }]), '2027-02-01', '2027-01-02');
  assert.equal(r.ok, true);
});

test('rejects a date after the assignment and never repairs it', () => {
  assert.equal(validateSubtasks(steps([{ title: 'Late', due_date: '2027-02-02' }]), '2027-02-01', '2027-01-02').ok, false);
  assert.equal(validateSubtasks({ steps: [{ title: 'Only one', due_date: '2027-01-20' }] }, '2027-02-01', '2027-01-02').ok, false);
});

test('rejects a date before today', () => {
  assert.equal(validateSubtasks(steps([{ title: 'Old', due_date: '2026-12-01' }]), '2027-02-01', '2027-01-02').ok, false);
  assert.equal(validateSubtasks(steps([{ title: 'Now', due_date: '2027-01-02' }]), '2027-02-01', '2027-01-02').ok, true);
});
