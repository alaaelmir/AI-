# 22. Assignment steps from a description

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Issue #111 asks to propose steps and dates from an assignment description. Assignments currently
store a title, due date, weight and topics, not a long description. The steps must not be saved
until the student confirms them, and no step may be due after the assignment.

## Decision

A new `suggest-subtasks` Edge Function reads a description the student types, checks the JWT and
assignment ownership, counts the call against the 20 AI runs per day, and returns validated steps.
The app shows them for editing. Saving writes `assignment_subtasks`. A trigger rejects a step due
after the assignment. Invalid model output is rejected, never repaired.

## Consequences

- The student can change titles and dates before anything is stored.
- A step after the deadline is refused by both the validator and the database.
