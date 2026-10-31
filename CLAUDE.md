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

## Architecture guardrails

- API layer: routing, validation, JWT auth, errors. No business logic.
- Feature modules reach the DB only through the repository layer.
- PDF extraction and LLM calls run in the background worker, never in a request handler. MVP exception (ADR 0008): the `process-document` Edge Function answers 202 and does the work after the response.
- LLM calls go through the AI service adapter; validate structured output against a schema.
- MVP study plans call the LLM only from the `generate-plan` Edge Function (ADR 0007). Never call the LLM from the client, and never expose the LLM key to the app.
- Validate LLM output with `supabase/functions/_shared/validate.ts` before saving.
- Every protected endpoint checks the token and resource ownership.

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
- `Lab5_Design_StudentCompanion (1).docx` is the original design source; `docs/*.png`
  are Lab 5 figures. If a PNG disagrees with `docs/architecture.md`, follow the markdown.
- Add recurring mistakes here as they appear.
