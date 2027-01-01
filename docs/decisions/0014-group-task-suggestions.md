# 14. Group projects: suggested tasks are drafts, and reassigning is a database function

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

Groups want help splitting work (#122). Group data includes classmates' names and email addresses.

## Decision

A new `suggest-tasks` Edge Function, for the project owner only, sends the title, deadline, an
optional description, existing task descriptions and the number of members. Members are numbers, not
names. It returns drafts and saves nothing; the owner edits them and the app inserts them like
hand-written tasks. A suggestion counts against the 20 lecture runs per day. Reassigning goes through
`reassign_task`, a security-definer function, because an update grant would also let the assignee
hand their task to someone else.

## Consequences

- A bad suggestion costs nothing but the run.
- The model knows nothing about who is good at what.
- A finished task keeps its assignee.
- Tasks created from suggestions notify assignees like any other task.
