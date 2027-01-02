# CLAUDE.md

This file gives Claude (Claude Code, the Claude desktop/web app, and the Claude
VS Code extension) context about this repository.

**Read [`AI_CONTEXT.md`](AI_CONTEXT.md) first — it is the single source of truth**
for the project summary, tech stack, structure, and conventions. Everything below
just adds Claude-specific working notes.

## Project in one line

AI-Powered Student Companion: Expo (React Native) client + Supabase for courses,
deadlines, LLM-generated (Groq) study plans (ADR 0007), and lecture PDF summaries/quizzes
(ADR 0008). The MVP code is in `src/` and `supabase/`. The Express/Next design (ADR 0003)
is post-MVP.

## How to work in this repo

- Follow every rule in `AI_CONTEXT.md` (style, secrets, dependencies, tests, commits).
- Before making changes, skim `docs/requirements.md`, `docs/architecture.md`, and
  `docs/decisions/`.
- Check whether code exists in `src/` or `supabase/` before claiming a feature is implemented.
- Plan first for anything touching more than two files; wait for approval.
- Keep changes small and focused. Explain non-obvious choices in the PR description.
- When behavior changes, update `docs/CHANGELOG.md` in the same change.
- Never push to `main`. Use `feat/<short-name>` branches and PRs (`CONTRIBUTING.md`).
- Run the project's tests before claiming something works; report real output.
- Windows + Git Bash dev machines: use forward slashes, LF line endings.

## Backlog status (Claude's job)

When working on an issue, move its card on the StudyCompanion board
(`alaaelmir`, project 1) as the work changes state, without being asked.

| Status      | Move when                                                              |
|-------------|------------------------------------------------------------------------|
| Ready       | Issue picked up and scoped; plan written or awaiting approval          |
| In progress | Starting to change code (also when review feedback reopens the work)   |
| In review   | PR is open and waiting for a teammate                                  |
| Done        | PR is merged, or the issue is closed. Never just because code is written |

- Move at the moment the state changes, one issue at a time, and say which status you set.
- Blocked or abandoned: move back to Ready and say why.
- Put `Closes #N` in the PR body so merging closes the issue.
- Only move issues you are working on. If a move fails, report it; don't claim it happened.

```bash
# N = issue number. item-add returns the existing card if the issue is already on the board.
item=$(gh project item-add 1 --owner alaaelmir --url "https://github.com/alaaelmir/AI-/issues/N" --format json -q .id)
# Ready 61e4505c | In progress 47fc9ee4 | In review df73e18b | Done 98236657
gh project item-edit --id "$item" --project-id PVT_kwHODglKd84Btw9i \
  --field-id PVTSSF_lAHODglKd84Btw9izhr4xps --single-select-option-id 47fc9ee4
```

## Architecture guardrails

MVP (what is built, see `docs/architecture.md`):

- Authorization is Postgres RLS. Every new table gets RLS and an owner or membership policy. Clients get only the writes they need (column-level grants, no update policy where the server owns the field).
- Anything privileged goes through an Edge Function or a security-definer SQL function, never the client.
- PDF extraction and LLM calls never run in the client. `process-document` answers 202 and does the work after the response (ADR 0008).
- Only `generate-plan`, `process-document`, `generate-flashcards`, `explain-answer`, `ask-lecture` and `ask-copilot` call the LLM (ADR 0007, 0008, 0010 to 0012, 0018). Never call the LLM from the client, and never expose the LLM key to the app.
- Only `generate-plan`, `process-document`, `generate-flashcards`, `explain-answer`, `ask-lecture`, `suggest-tasks`, `extract-deadlines`, `translate-text`, `process-recording` and `study-notes` call the LLM (ADR 0007, 0008, 0010 to 0012, 0014, 0016, 0020, 0023). Never call the LLM from the client, and never expose the LLM key to the app.
- Validate LLM output with `supabase/functions/_shared/validate.ts` (plans) or `validate-doc.ts` (summary + quiz) before saving. Reject, never repair.
- Every Edge Function checks the JWT and resource ownership.

Post-MVP target (ADR 0002 to 0006, not built): API layer without business logic, feature modules reaching the DB only through a repository layer, a job worker for PDF/LLM, an AI service adapter, and a `SchedulingStrategy`. Do not describe these as existing.

## Useful commands

```bash
# one-time setup (git hooks):  ./scripts/setup.sh
# refresh README tree:         ./scripts/update-structure.sh
# check docs consistency:      ./scripts/check-docs.sh
# all commands below run from src/
# install deps:   npm install
# run the app:    npx expo start --web
# typecheck:      npm run typecheck
# unit tests:     npm run test:unit  # node --test, no Deno needed
# SQL tests:      npm run test:sql   # migrations + supabase/tests/*.sql on PGlite
# everything:     npm test
# deploy drift:   ./scripts/check-deploy.sh   # needs supabase login + link
```

## Project-specific guidance

- Never claim proposed features (queue, Node scheduler, email/push) exist until code lands.
- Lecture PDFs and LLM prompts may contain student data. Don't log full contents.
- `assignments/Lab5.docx` is the original design source (post-MVP design). Its
  figures (`docs/figure-*.png`) show that design too, not the MVP. If a figure or Lab 5 disagrees with `docs/architecture.md`, follow the markdown.
- Add recurring mistakes here as they appear.
