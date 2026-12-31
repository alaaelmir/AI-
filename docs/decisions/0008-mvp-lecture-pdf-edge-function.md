# 8. MVP: lecture PDFs processed in a Supabase Edge Function

- **Status:** Accepted
- **Date:** 2026-10-31
- **Supersedes:** #5 (jobs and storage, for the MVP only)

## Context

ADR 5 planned a Postgres job table, a Node worker, and local-disk storage for
lecture PDFs. ADR 7 moved the MVP to Expo + Supabase with no server and no
worker. FR-3 (PDF to summary and quiz) still has to ship in the MVP, and the
rule that PDF and LLM work stays out of the request path still holds.

## Decision

- Upload: the client puts the PDF in a private Supabase Storage bucket
  (`lectures`, PDF only, 10 MB, objects under `<user_id>/`), then inserts a
  `documents` row with status `PROCESSING`.
- Processing: the `process-document` Edge Function checks ownership through
  the caller's JWT, claims the row, returns `202`, and finishes the work with
  `EdgeRuntime.waitUntil`: extract text (`unpdf`), call Groq through ADR 6's
  adapter, validate against a schema, then set `READY` or `FAILED`.
- Limits enforced in the function, not trusted from the client: `%PDF-` header,
  10 MB, 40 pages, at least 200 characters of text (no OCR, FR-3.6), 20 runs per
  user per 24 h counted in `document_jobs` (survives document deletion).
- Retries: up to 3 LLM attempts with 1 s and 3 s back-off (FR-3.7).
- Clients cannot update `documents`. Status, summary and quiz are written with
  the service role, so a student cannot forge a result. Only the run that
  still holds the claim may write.
- NFR-8: a `PROCESSING` row with no live run (killed by the platform time
  limit) is shown as failed after 5 minutes and can be retried.
- New dependencies, agreed with the team: `expo-document-picker` (client),
  `unpdf` (Edge Function).

## Consequences

- No worker to host, but the run is bounded by the Edge Function wall-clock
  limit. Worst case is 3 LLM attempts of 40 s each plus back-off, which fits
  a 40-page PDF but leaves little spare time. A PDF that needs more would
  need the Node worker of ADR 5 back.
- The lecture text sent to the model is capped at 60,000 characters, so the
  tail of a very long PDF is not summarized.
- Update 2026-12-31 (#89): the cap is now 18,000 characters, taken from the start of every page, to fit Groq's per-minute token limit.
- Orphaned storage objects are possible if a course were ever deleted
  (courses are only archived in the app today).
- ADR 5 stays as the post-MVP design.
