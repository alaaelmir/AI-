# 4. Study plans are algorithmic, not LLM-generated

- **Status:** Superseded by #7 (MVP only)
- **Date:** 2026-10-29

## Context

The README and `AI_CONTEXT.md` said an LLM generates study plans. Lab 5, the
UC-2 sequence diagram, and FR-2 describe a `SchedulingStrategy` (Strategy
pattern) with no LLM. Mixing the two would make plans non-deterministic, cost
money, and contradict the design already submitted for Lab 5.

## Decision

FR-2 study plans are produced by application code (`SchedulingStrategy`).
Default: earliest-deadline-first, then round-robin topics inside availability
windows. The LLM is used only for FR-3 (lecture summary + quiz).

Extra strategies (balanced load, spaced repetition) and any LLM-written plan
copy are out of MVP. Rebalance is v1 Should, still algorithmic.

## Consequences

- UC-2 can be unit-tested without a provider key.
- Product copy should say “generated study plans”, not “AI study plans”.
- The course still has an AI-assisted component: lecture processing.
