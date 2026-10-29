# 6. OpenAI-compatible LLM adapter

- **Status:** Accepted
- **Date:** 2026-10-29

## Context

Summaries and quizzes need an LLM. The exact vendor was open. Locking the
application modules to one SDK would violate NFR-9.

## Decision

All LLM access goes through an adapter that speaks an **OpenAI-compatible**
chat/completions HTTP API (`LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`).
The first concrete adapter targets OpenAI. Switching to another compatible
endpoint (or a later official provider adapter) must not change feature
modules.

Lecture text is not logged in full. Output is schema-validated before save.
Cost is bounded by 20 jobs per user per 24 hours and 40 pages per PDF.

## Consequences

- MVP can run against OpenAI or a compatible proxy without code changes
  beyond env vars.
- Provider retention policy must be reviewed before any production class data
  is sent.
