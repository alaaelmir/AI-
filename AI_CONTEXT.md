# AI Context — Single Source of Truth

> **What is this file?**
> This is the one place your team describes the project *to AI assistants*
> (GitHub Copilot, Claude, Cursor, Gemini, etc.). Every AI tool config in this
> repo points back to this file, so you only maintain **one** set of instructions.
>
> Keep it short, current, and honest. If the project changes, update this file in
> the same commit. Treat it like code.

---

## 1. Project summary

**Name:** AI-Powered Student Companion
**One-liner:** A web app that gives university students one dashboard for courses, deadlines, generated study plans, lecture summaries/quizzes, and group-project tracking.
**Primary users:** University students (individually and in group projects).
**The AI-assisted component:** An LLM (OpenAI-compatible adapter) generates summaries and quizzes from uploaded lecture PDFs. Slow PDF extraction and LLM calls run after the request returns `202`, not in the request path (MVP: Edge Function `process-document`, ADR 0008; post-MVP: a worker). **MVP study plans are LLM-generated (ADR 0007)** by a Supabase Edge Function calling Groq; output is validated before saving. Post-MVP, a `SchedulingStrategy` may replace it (ADR 0004).

**Team:** Alaa Elmir, Khadija Neji, Imen Nasr — CS 488, AI-First Software Engineering.
**Status:** Design complete for MVP. Architecture and stack are accepted (ADRs 0002–0006). The MVP (auth, courses/exams/assignments, dashboard, study plan with rebalance, lecture PDF summary + quiz, group projects, in-app notifications) is in `src/` (Expo) and `supabase/`. Do not assume anything else is implemented.

Main features:
- Academic organization: courses, assignments, exams, deadlines.
- Study planning from upcoming exams, topics, and weekly availability.
- Lecture assistance: PDF upload → summary + quiz (LLM).
- Group projects: task assignment and progress tracking (v1, after MVP).
- Progress dashboard: workload, progress, upcoming deadlines.
- In-app notifications for deadlines / task assignment / document ready (v1).

Docs:
- Requirements (SRS of record): [`docs/requirements.md`](docs/requirements.md)
- Architecture + REST list: [`docs/architecture.md`](docs/architecture.md)
- Original Lab 5: `Lab5_Design_StudentCompanion (1).docx`
- Diagrams in `docs/` (Lab 5 PNGs; markdown wins on conflict)
- Decisions: [`docs/decisions/`](docs/decisions/)

## 2. Tech stack

Locked for MVP. Changing one of these requires an ADR.

| Layer       | Choice                                                                 |
|-------------|------------------------------------------------------------------------|
| Language    | TypeScript                                                             |
| Frontend    | Expo (React Native) in `src/` (ADR 0007)                               |
| Backend     | Supabase (Postgres + Auth + Edge Functions) in `supabase/` (ADR 0007)  |
| Database    | Supabase Postgres with row-level security                              |
| Auth        | Supabase Auth (email + password)                                       |
| AI          | Groq (gpt-oss-120b) via OpenAI-compatible API (`LLM_BASE_URL`), study plans in the Edge Function |
| Async work  | PostgreSQL job table + Node worker                                     |
| Storage     | Local disk (`UPLOAD_DIR`) behind a storage interface                   |
| Notifications | In-app `Notification` rows; no email/push in v1                      |
| Package mgr | npm                                                                    |
| Testing     | `node --test` (TypeScript) + SQL tests on PGlite (`npm test` in `src/`)  |
| Deploy      | none yet                                                               |

## 3. Project structure

Layered modular monolith: web client → REST API → feature modules → repository layer → DB.

Current repo:
- `docs/` — requirements, architecture, ADRs, changelog, setup, diagrams
- `scripts/` — `setup.sh`, `update-structure.sh`, `check-docs.sh`
- `stack-appendices/` — Node appendix still useful; ignore python/other
- `.github/`, `.githooks/` — CI and git hooks

Planned (create when code starts):
- `apps/web` — Next.js client
- `apps/api` — Express API, worker, scheduler, repositories
- `packages/shared` — optional shared types
- `tests/` or colocated `*.test.ts`

Architecture rules:
- The API layer is the single entry point: routing, input validation, authN/authZ, error handling.
- Feature modules hold business logic and reach the DB only through the repository layer.
- Dashboard/notifications read through repositories; do not import other modules' internals.
- PDF and LLM work goes through the job worker; uploads return `202 Accepted`.
- LLM access only through the AI service adapter; validate structured output before saving.
- MVP study plans: only the `generate-plan` Edge Function calls the LLM; validate its output before saving (ADR 0007).

## 4. Conventions the assistant MUST follow

- **Style:** follow the existing code style and `.editorconfig`. Don't reformat unrelated code.
- **Naming:** camelCase for variables/functions, PascalCase for classes/React components/types, kebab-case for file names, snake_case for DB tables and columns.
- **Comments:** explain *why*, not *what*. Match the density of surrounding code.
- **Dependencies:** do **not** add a new library without the team agreeing first. Prefer the standard library.
- **Secrets:** never hardcode keys/passwords/LLM API keys. Use `.env` (gitignored). See `.env.example`.
- **Input handling:** validate all API input; use parameterized queries only; validate uploaded files (PDF type, 10 MB, 40 pages).
- **Auth:** every non-public endpoint checks the JWT and that the user owns or may access the resource.
- **LLM output:** treat as untrusted; parse into a schema, handle failure/retry, never execute it.
- **Tests:** new features come with at least one test.
- **Commits:** small and focused. Update `docs/CHANGELOG.md` when behavior changes.
- **Decisions:** a non-trivial architecture or stack choice gets an ADR from `docs/decisions/TEMPLATE.md`.
- **Workflow:** never push to `main`; work on `feat/<short-name>` branches and open a PR. See `CONTRIBUTING.md`.
- **Requirements:** if something is not in `docs/requirements.md`, do not invent it.

## 5. What NOT to do

- Don't invent requirements — if something is unclear, ask or leave a `TODO` with your name.
- Don't present proposed design as implemented, in docs or code comments.
- Don't delete or rewrite large sections you weren't asked to touch.
- Don't commit generated files, build output, `node_modules/`, or `.env`.
- Don't run LLM or PDF processing inside a request handler.
- Don't call the LLM from the client or expose the LLM key to the app.
- Don't paste private user data, credentials, or students' lecture material into AI chats.

## 6. Glossary / domain terms

- **Study plan** — set of scheduled study sessions generated from upcoming exams, topics, and student availability by a scheduling strategy; can be rebalanced in v1.
- **Study session** — one scheduled block of study within a plan.
- **Deadline** — dated item (assignment due date, exam date) tracked per course.
- **Lecture document** — a PDF the student uploads; yields extracted text, a summary, and a quiz.
- **Processing job** — queued background task (extraction + LLM call) with a tracked status and retries.
- **AI service adapter** — provider-neutral interface that builds prompts, calls the LLM, and validates structured output.
- **Group project** — shared project with members and assignable tasks; progress is derived from task status (v1).
- **Repository layer** — data-access code that is the only path from modules to PostgreSQL.
- **Notification** — in-app record for deadline, task assignment, or document-ready events.
- **ADR** — Architecture Decision Record, stored in `docs/decisions/`.
- **MVP** — first coding increment: auth, academic items, study plans, PDF AI, dashboard. See `docs/requirements.md` §11.

---

_Last updated: 2026-10-29. Review this file at the start of every work session._
