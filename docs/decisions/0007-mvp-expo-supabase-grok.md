# 7. MVP: Expo (React Native), Supabase, Grok study plans

- **Status:** Accepted
- **Date:** 2026-10-29
- **Supersedes:** #3 (client and backend), #4 (for the MVP only)

## Context

The prof asked for a working MVP. The team wants React Native and the least
complexity. ADR 3 chose Next.js + Express + local Postgres. ADR 4 chose an
algorithmic scheduler for study plans. The team decided to have an LLM (Grok)
generate plans instead, so the MVP shows a visible AI feature. MVP scope: auth,
courses/exams/assignments, study plan. No PDFs, no groups, no worker.

## Decision

- Client: Expo (React Native, TypeScript).
- Backend: Supabase (Postgres + Auth). No Express, no queue, no worker.
- Authorization: Postgres row-level security, one owner per row.
- Study plan: one Supabase Edge Function calls Grok through ADR 6's
  OpenAI-compatible adapter (`LLM_BASE_URL=https://api.x.ai/v1`,
  `LLM_API_KEY`, `LLM_MODEL`). Output is schema-validated, and the function
  rejects any session after its exam date or outside availability (FR-2.4).
- The key lives only in Edge Function secrets, never in the app bundle.

## Consequences

- No JWT or password-hash code, and no server to host.
- ADR 4's reasons still apply: plans are non-deterministic, cost money, and
  need a provider key to test. The schema and date checks bound that risk.
  Keep `SchedulingStrategy` as an interface so the algorithmic version can
  return later.
- ADR 3 and ADR 4 remain for the post-MVP design. Supabase locks us to its auth
  and data layer.
- Pick `LLM_MODEL` from xAI's live model list, not from memory.
