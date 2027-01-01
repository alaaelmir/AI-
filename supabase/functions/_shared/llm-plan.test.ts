import assert from 'node:assert/strict';
import { test } from 'node:test';
import { llmPlan } from './llm-plan.ts';
import type { PlanInput } from './strategy.ts';

const config = { baseUrl: 'http://llm.test/v1/', apiKey: 'k', model: 'm' };
const now = new Date(Date.now());
const at = (days: number) => new Date(Math.floor(now.getTime() / 86_400_000 + days) * 86_400_000 + 10 * 3_600_000).toISOString();
const input: PlanInput = {
  exams: [{ id: 'a', title: 'Maths', due_at: at(10) }],
  rules: { weeklyHours: 10, tzOffsetMinutes: 0, dayStartHour: 8, dayEndHour: 22, maxDayMinutes: 180,
    busy: [{ weekday: 0, start_minute: 480, end_minute: 600 }] },
  now,
  kept: [],
  owed: null,
  finishedTopics: [],
  topics: 'limits',
};

test('LLM strategy: sends the limits and busy times, retries once with the reason', async (t) => {
  const prompts: string[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: { body: string }) => {
    prompts.push(JSON.parse(init.body).messages[0].content);
    const plan = { sessions: prompts.length === 1 ? [] : [{ exam_id: 'a', topic: 'limits', starts_at: at(2), duration_minutes: 60 }] };
    return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(plan) } }] }));
  });
  const result = await llmPlan(config)(input);
  assert.ok(result.ok);
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /Mon 8:00-10:00/);
  assert.match(prompts[0], /Topics to cover.*limits/);
  assert.doesNotMatch(prompts[0], /REBALANCE/);
  assert.match(prompts[1], /rejected: sessions missing or empty/);
});

test('LLM strategy: a service error is reported, never a partial plan', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('no', { status: 503 }));
  assert.deepEqual(await llmPlan(config)(input), { ok: false, error: 'the AI service returned 503' });
});

test('LLM strategy: a rate limit is reported at once, without a second call', async (t) => {
  let calls = 0;
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async () => { calls++; return new Response('slow down', { status: 429 }); });
  assert.deepEqual(await llmPlan(config)(input), { ok: false, error: 'ProviderBusy' });
  assert.equal(calls, 1);
});
