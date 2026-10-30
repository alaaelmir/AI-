# 3. TypeScript, Next.js, Express, PostgreSQL

- **Status:** Superseded by #7 (client and backend)
- **Date:** 2026-10-29

## Context

Lab 5 and the architecture diagram already assumed Next.js/React, Node/Express,
and PostgreSQL (optionally on Supabase). `AI_CONTEXT.md` still treated
TypeScript vs JavaScript and Next vs React as open, which would block a
consistent MVP scaffold.

## Decision

- **TypeScript** everywhere (web, API, worker, shared types).
- **Next.js (App Router)** for the web client only. Business logic does not
  live in Next.js route handlers.
- **Node.js 20 + Express** for the REST API, worker, and scheduler.
- **PostgreSQL** via `DATABASE_URL`. Local Postgres for MVP. Supabase is an
  optional host later, not a required product dependency.
- **Vitest** for tests. **bcrypt** for password hashing.

## Consequences

- Scaffold as two apps (`apps/web`, `apps/api`) rather than a single Next
  full-stack app.
- CI already uses Node 20 when `package.json` exists.
- The `stack-appendices/` Node notes apply; Python/other appendices are unused.
