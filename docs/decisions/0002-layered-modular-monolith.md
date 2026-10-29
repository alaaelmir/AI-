# 2. Layered modular monolith with Scrum

- **Status:** Accepted
- **Date:** 2026-10-29

## Context

Lab 5 compared Scrum vs Waterfall and layered modular monolith vs microservices
vs BaaS-only. The team is three people, one semester, with a mix of CRUD and
slow AI work.

## Decision

Develop with **Scrum, two-week sprints**. Architecture is a **layered modular
monolith**: Next.js client → Express REST API → feature modules → repository
layer → PostgreSQL, plus a background worker for PDF/LLM jobs.

Microservices and a BaaS-only (edge functions, no custom backend) design are
rejected. Managed Postgres remains allowed later via `DATABASE_URL`.

## Consequences

- One codebase and one deployment story.
- Module boundaries must be enforced by folders and reviews, not by process
  isolation.
- Slow PDF/LLM work stays off the request path.
