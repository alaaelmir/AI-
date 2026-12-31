# 11. Explaining quiz answers: a cached, on-request LLM call

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

A student who answers wrong sees which option was correct but not why (#126). The Groq quota is
small and shared by the team (#89).

## Decision

A new `explain-answer` Edge Function explains one question on request, from the question and up to
8,000 characters of the lecture's page text. The result is cached per question, whatever wrong
option the student chose. A new explanation counts against the same 20 lecture runs per day as
`process-document`; a cached one does not.

## Consequences

- A question costs one call at most, however often the quiz is retaken.
- The explanation says why the correct answer is right, not why the chosen one is wrong.
- A long lecture may give context that misses the relevant page.
- The call is inside the request path, as for flashcards (ADR 0010).
