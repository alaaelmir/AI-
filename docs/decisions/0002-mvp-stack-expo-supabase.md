# 2. MVP stack: Expo (React Native) + Supabase

- **Status:** Proposed
- **Date:** 2026-10-29

## Context

The prof asked for a working MVP. Team wants React Native and minimal
complexity. Earlier docs proposed Next.js web + Express + job queue. MVP scope
is auth, courses/exams/assignments, and AI study plan only. No PDFs, no groups.

## Decision

- Client: Expo (React Native, TypeScript).
- Backend: Supabase (Postgres + Auth). No Express, no queue, no worker.
- AI: one Supabase Edge Function calls one LLM provider, returns JSON
  validated against a schema. Provider key stays server-side.
- Authorization: Postgres row-level security, one owner per row.

## Consequences

- Much less code: no JWT or password-hash code, no server to host.
- Edge Function replaces the AI adapter; swapping providers means editing one file.
- Supersedes the Next.js/Express/queue proposal for v1. Revisit the worker when
  PDF summaries are added.
- Locked to Supabase for auth and data.
