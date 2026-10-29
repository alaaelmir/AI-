# 5. Job table, local files, in-app notifications

- **Status:** Accepted
- **Date:** 2026-10-29

## Context

Architecture left the queue, object storage, and reminder channel unspecified.
Redis, S3, and email would add accounts and ops before any student feature
works.

## Decision

- **Jobs:** PostgreSQL job table + a Node worker process. No Redis in MVP.
- **Files:** local disk behind a storage interface (`UPLOAD_DIR`). Swap to
  S3-compatible storage later without changing document-processing logic.
- **Notifications:** persist `Notification` rows and show them in the app.
  Email and push are out of v1.

## Consequences

- One-machine deploy (API + worker + Postgres) is enough for the course.
- Local disk is not safe across multiple API instances.
- FR-1.7 and FR-4.6 are in-app only.
