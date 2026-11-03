import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseModelPlan } from './plan-json.ts';

const plan = { sessions: [{ exam_id: 'e1', topic: 'Graphs', starts_at: '2026-11-04T10:00:00Z', duration_minutes: 60 }] };

test('reads a plan object or a JSON string', () => {
  assert.deepEqual(parseModelPlan(plan), plan);
  assert.deepEqual(parseModelPlan(JSON.stringify(plan)), plan);
});

test('strips a json fence and a leading sentence', () => {
  const fenced = '```json\n' + JSON.stringify(plan) + '\n```';
  assert.deepEqual(parseModelPlan(fenced), plan);
  assert.deepEqual(parseModelPlan('Here is the plan:\n' + JSON.stringify(plan)), plan);
});

test('turns a numeric duration string into an integer', () => {
  const raw = { sessions: [{ ...plan.sessions[0], duration_minutes: '90' }] };
  const parsed = parseModelPlan(raw) as { sessions: { duration_minutes: number }[] };
  assert.equal(parsed.sessions[0].duration_minutes, 90);
});

test('returns null when there is no JSON object', () => {
  assert.equal(parseModelPlan(null), null);
  assert.equal(parseModelPlan('not a plan'), null);
});
