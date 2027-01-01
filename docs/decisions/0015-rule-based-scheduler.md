# 15. A rule-based study planner beside the LLM

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

ADR 0004 designed an algorithmic `SchedulingStrategy`; ADR 0007 made the LLM the planner. The LLM
has a small shared quota and can be down. FR-2.8 asks that the planner can be replaced without
changing the client or the API (#53).

## Decision

`SchedulingStrategy` is a function from the planner input to a validated plan. There are two:
`llmPlan` (the default) and `rulePlan`. The `PLAN_STRATEGY` secret picks one: unset or `llm`, or
`rules`; any other value is an error.

`rulePlan` plans six one-hour sessions for each exam (one per topic if there is one exam and more
topics), earliest exam first, on the least loaded day nearest an even spread up to the exam. A
rebalance moves the unfinished sessions. It accepts a slot only if `validatePlan` does, so limits
and busy times stay defined in one place.

## Consequences

- Planning works with no LLM key and gives the same plan for the same input.
- It knows nothing about difficulty: every exam gets the same time, and with several exams the
  typed topics are not used (session names are "<exam>: review N").
- When time runs out, later exams get fewer sessions or none, without a warning.
- The 20 runs a day limit (NFR-12) applies to both planners.
- No automatic fallback to rules when the LLM fails; that would need its own decision.
