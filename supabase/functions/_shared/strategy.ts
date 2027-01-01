// #53: how a study plan is produced. Every strategy returns a plan that passed validatePlan.
// No Deno/Node APIs, so strategies run under `node --test`.
import type { Exam, Result, Rules, Slot } from './validate.ts';

export type PlanInput = {
  exams: (Exam & { title: string })[];
  rules: Rules;
  now: Date;
  // Sessions that stay on the calendar: they count toward the caps and may not be overlapped.
  kept: Slot[];
  // Rebalance: the unfinished sessions to redistribute. Null for a new plan.
  owed: { exam_id: string; topic: string; duration_minutes: number }[] | null;
  finishedTopics: string[];
  topics: string;
};

export type SchedulingStrategy = (input: PlanInput) => Promise<Result>;

// The PLAN_STRATEGY secret. Unset means the LLM; a typo is an error, not a silent default.
export function strategyName(value: string | undefined): 'llm' | 'rules' | null {
  const name = (value ?? '').trim().toLowerCase();
  if (name === '' || name === 'llm') return 'llm';
  return name === 'rules' ? 'rules' : null;
}
