# 21. Mock exams from lecture text

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Issue #109 asks for a mock exam generated from a course's lectures, with grading, explanations
and a report. Lecture page text is already stored (ADR 0009). The answer key must not reach the
app before the student submits. Short answers cannot be marked by an exact string match.

## Decision

Two Edge Functions call the LLM. `generate-exam` writes the exam and the answer key with the
service role. The client may read only the prompt and choices. `submit-exam` grades multiple
choice and true/false exactly, asks the model to mark short answers, and stores the report.
Short-answer marks are shown as AI estimates. Each generate or short-answer grade counts toward
5 mock-exam runs per rolling 24 hours. Invalid model output is rejected, never repaired.

## Consequences

- A student cannot read the answer key from the questions table.
- Short-answer marks can be wrong; the report says they are estimates.
- The exam uses at most the first stored lecture text of the course, capped like other lecture prompts.

## Amendment

The exam is started from the Lectures page. `course_id` is optional: without it the exam uses
the ready lectures of all the student's courses, and `mock_exams.course_id` is null (0038).
