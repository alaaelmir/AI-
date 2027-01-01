# 17. Academic Copilot: one read-only question box, short keys, nothing stored

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

Students have courses, deadlines, a plan and quiz results on separate screens and want one answer
to "what should I study?" (#114). The token quota is small and shared (#89). Weak topics (#93) are
not built.

## Decision

A new `ask-copilot` Edge Function reads, with the caller's JWT, their open deadlines (20), their
unfinished sessions from 7 days back to 14 ahead (20) and the last quiz score of up to 10
lectures, and sends only titles, course codes and names, dates and scores to the LLM. Each entry
has a short key; a reply citing a key that was not sent is rejected. It writes nothing except one
row per question in `copilot_questions` for a limit of 10 per rolling 24 hours (service role).
Nothing of the question or answer is stored or logged.

## Consequences

- It cannot change a deadline or a plan. Actions would need a new decision.
- No memory: each question stands alone.
- Course names and titles the student typed go to the LLM provider.
- Caps mean a very busy student's later items are left out without saying so.
- A valid key shows what the model pointed at, not that the advice is right.
- Quiz scores stand in for weak topics until #93.
