# Changelog

All notable changes to this project. Newest at the top. Keep entries short and
human — one line per change. Based on [Keep a Changelog](https://keepachangelog.com).

Categories: **Added**, **Changed**, **Fixed**, **Removed**.

## [Unreleased]

### Added
- `reschedule-session` Edge Function: moving a study session is now checked on the server for overlap, the 3h daily cap, waking hours and the exam date (migration `0004` stops clients changing `starts_at` directly). CI now typechecks the app and runs all unit tests. 5 new node tests.
- Lecture PDFs: upload, background summary + 5-question quiz, take the quiz and see the score, delete, retry (FR-3). `process-document` Edge Function, migration `0003`, ADR 0008, new deps `expo-document-picker` and `unpdf`. 8 new node tests.
- Dashboard tab (7-day deadlines, overdue, today's sessions, weekly workload, progress), Profile tab, edit/delete/archive for courses and items, hours logging, exam duration/topics, assignment estimate/weight, day-grouped plan with reschedule (migration `0002`; 5 new node tests).
- MVP app: Expo client in `src/` (login, courses, exams/assignments, Upcoming list, Plan tab) and Supabase migration, `generate-plan` Edge Function, and plan validator in `supabase/`.
- ADR 0007: MVP uses Expo + Supabase, and an LLM (Groq) generates study plans. Plans now respect waking hours, a 3h daily cap, the student timezone, and optional topics.
- SRS of record in `docs/requirements.md` with MVP vs v1, closed questions, and concrete limits.
- Architecture REST list, enums, and infra choices aligned with Lab 5.
- ADRs 0002–0006 (monolith, stack, algorithmic study plans, jobs/storage/notifications, LLM adapter).
- Initial project scaffold from the CS 488 starter template.

### Changed
- MVP study plans are LLM-generated (ADR 0007), superseding ADR 0004 for the MVP. `CLAUDE.md` and `AI_CONTEXT.md` updated to match.
- README, `AI_CONTEXT.md`, setup, and `.env.example` now match the locked MVP design.
- Study plans are documented as algorithmic; the LLM is lecture summaries/quizzes only.

<!--
Example of a real entry once you start building:

## [Unreleased]

### Added
- Study-partner matching by course (#12)

### Fixed
- Crash when the search box was empty (#15)
-->
