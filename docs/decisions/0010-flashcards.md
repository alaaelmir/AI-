# 10. Flashcards: a third Edge Function that calls the LLM

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

Students want to revise between quizzes (#91). Page text is now stored (ADR 0009), and Groq allows
8,000 tokens per minute and 100 requests per day for the whole team (#89).

## Decision

A new `generate-flashcards` Edge Function makes about 10 cards from the stored page text, on
request only. It answers when the cards are saved (like `generate-plan`), not with a `202`: it is
one short call with no PDF to extract. Each request counts against the same 20 lecture runs per
day as `process-document`. Cards are generated once per lecture. The review schedule is computed
in the app from the review history.

## Consequences

- No new cost for students who do not use flashcards, and no second quota to explain.
- The LLM call is inside the request path, an exception to the rule for lecture work. A failure
  shows a message and the student tries again.
- A student cannot regenerate a set without first deleting every card.
- A long lecture gives cards from only the start of each page (the 18,000-character cap).
