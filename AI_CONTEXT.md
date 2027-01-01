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
**Status:** Design complete for MVP. Architecture and stack are accepted (ADRs 0002–0008; 0007 and 0008 define the MVP stack). The MVP (auth, courses/exams/assignments, dashboard, study plan with rebalance, lecture PDF summary + quiz, group projects, in-app notifications) is in `src/` (Expo) and `supabase/`. Do not assume anything else is implemented.

Main features:
- Academic organization: courses, assignments, exams, deadlines.
- Study planning from upcoming exams, topics, and weekly availability.
- Lecture assistance: PDF upload → summary + quiz (LLM).
- Group projects: task assignment and progress tracking (built, FR-4).
- Progress dashboard: workload, progress, upcoming deadlines.
- In-app notifications for deadlines / task assignment / document ready (built, FR-7).

Docs:
- Requirements (SRS of record): [`docs/requirements.md`](docs/requirements.md)
- Architecture as built, data model, Edge Function interface, and Lab 5 differences: [`docs/architecture.md`](docs/architecture.md)
- Original Lab 5: `assignments/Lab5.docx` (post-MVP design); its figures are `docs/figure-*.png` and also show the post-MVP design, not the MVP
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
| Async work  | Edge Function `waitUntil` for PDFs (ADR 0008); `pg_cron` for deadline reminders |
| Storage     | Supabase Storage, private `lectures` bucket (ADR 0008)                 |
| Notifications | In-app `Notification` rows; no email/push in v1                      |
| Package mgr | npm                                                                    |
| Testing     | `node --test` (TypeScript) + SQL tests on PGlite (`npm test` in `src/`)  |
| Deploy      | none yet                                                               |

## 3. Project structure

MVP as built: Expo client → Supabase (Postgres with RLS, Auth, Storage) + eight Edge Functions. See
[`docs/architecture.md`](docs/architecture.md). The layered modular monolith (Next.js + Express + worker,
ADRs 0002–0006) is the post-MVP design, not what is in the repo.

Current repo:
- `src/` — Expo app (`screens/`, `components/`, `lib/`) and its tests
- `supabase/` — `migrations/`, `functions/` (`generate-plan`, `reschedule-session`, `process-document`, `process-recording`, `_shared/` validators), `tests/` (SQL)
- `docs/` — requirements, architecture, ADRs, changelog, setup
- `scripts/` — `setup.sh`, `update-structure.sh`, `check-docs.sh`, `check-deploy.sh`
- `stack-appendices/` — Node appendix still useful; ignore python/other
- `.github/`, `.githooks/` — CI and git hooks

Not built (post-MVP design only): `apps/web`, `apps/api`, Express API, repository layer, Node worker,
job queue, AI adapter module, email/push.

Architecture rules (MVP):
- Authorization is Postgres RLS: one owner per row, membership for group projects. Every Edge Function checks the JWT and resource ownership.
- The client reads and writes tables through `supabase-js`; anything privileged (LLM, PDF work, validated session move, forced status) goes through an Edge Function or a security-definer SQL function.
- PDF and LLM work never runs in the client or inside a request path: `process-document` answers `202`, then works via `EdgeRuntime.waitUntil` (ADR 0008).
- Only the `generate-plan`, `process-document`, `generate-flashcards`, `explain-answer`, `ask-lecture`, `ask-copilot`, `suggest-tasks`, `extract-deadlines`, `translate-text`, `process-recording`, `generate-exam`, `submit-exam` and `suggest-subtasks` Edge Functions call the LLM (ADR 0007, 0008, 0010 to 0012, 0014, 0016, 0018, 0020, 0021, 0022); validate its output before saving.
- Only the `generate-plan`, `process-document`, `generate-flashcards`, `explain-answer`, `ask-lecture`, `suggest-tasks`, `extract-deadlines`, `translate-text`, `process-recording`, `generate-exam`, `submit-exam` and `suggest-subtasks` Edge Functions call the LLM (ADR 0007, 0008, 0010 to 0012, 0014, 0016, 0020, 0021, 0022); validate its output (`_shared/validate.ts`, `validate-doc.ts`, `validate-cards.ts`, `validate-explanation.ts`, `validate-chat.ts`, `validate-tasks.ts`, `validate-deadlines.ts`, `validate-translation.ts`, `validate-exam.ts`, `validate-subtasks.ts`) before saving.
- Post-MVP target (ADR 0002): API layer as single entry point, feature modules behind a repository layer, job worker for PDF/LLM, AI service adapter.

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
- Don't run LLM or PDF processing inside a request handler's response path (`process-document` answers `202` first).
- Don't call the LLM from the client or expose the LLM key to the app.
- Don't paste private user data, credentials, or students' lecture material into AI chats.

## 6. Glossary / domain terms

- **Study plan** — a student's scheduled study sessions for upcoming exams, generated by the LLM in `generate-plan` and accepted only if the validator passes; can be rebalanced. Not a table. With `PLAN_STRATEGY=rules` a rule-based `SchedulingStrategy` plans instead (ADR 0015).
- **Study session** — one scheduled block of study within a plan.
- **Deadline** — dated item (assignment due date, exam date) tracked per course.
- **Lecture document** — a PDF the student uploads; yields extracted text, a summary, and a quiz.
- **Processing job** — one extraction + LLM run, tracked by `documents.status` and a `document_jobs` row (used for the rate limit). MVP: runs inside `process-document`; post-MVP: a worker.
- **AI service adapter** — provider-neutral interface that builds prompts, calls the LLM, and validates structured output. MVP: an OpenAI-compatible `fetch` in each Edge Function; a shared adapter is post-MVP.
- **Group project** — shared project with members and assignable tasks; progress is derived from task status.
- **Repository layer** — post-MVP: data-access code that is the only path from modules to PostgreSQL. Not built; MVP uses RLS.
- **Notification** — in-app record for deadline, task assignment, or document-ready events.
- **ADR** — Architecture Decision Record, stored in `docs/decisions/`.
- **MVP** — what is built: auth, academic items, study plans, PDF AI, dashboard, group projects, in-app notifications. See `docs/requirements.md` §11.

---

_Last updated: 2026-11-02. Review this file at the start of every work session._
