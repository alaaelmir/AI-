# Full Setup Guide

Expo (React Native) client in `src/`, Supabase (Postgres, Auth, Storage, Edge Functions)
in `supabase/`. See `docs/decisions/0007-*.md` and `0008-*.md`.

## Prerequisites

- Git and **Node.js 24** (the tests run `.ts` files directly; CI uses Node 24)
- A Supabase project (free tier is enough) and the Supabase CLI (`supabase --version`)
- A Groq API key for study plans and lecture summaries. Everything else works without it.

## First run

```bash
git clone <your-repo-url> && cd <repo>
./scripts/setup.sh                 # git hooks (Git Bash / WSL; PowerShell: bash ./scripts/setup.sh)

cd src && npm install
cp ../.env.example .env            # fill EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo start --web               # http://localhost:8081
```

## Backend (once per Supabase project)

```bash
supabase login                     # opens a browser; or: supabase login --token <token>
supabase link --project-ref <ref>
supabase db push --yes             # applies supabase/migrations/*
supabase secrets set LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=... LLM_MODEL=openai/gpt-oss-120b
supabase functions deploy generate-plan
supabase functions deploy process-document
supabase functions deploy reschedule-session
```

- `pg_cron` must be enabled (Dashboard > Database > Extensions) before migration `0007`.
- If you ran older migrations by hand in the SQL editor, mark them applied first:
  `supabase migration repair --status applied 0001 0002` (list the ones you ran).
- Optional demo data: set `v_email` (your account) and `v_email2` (a teammate's account) at the top of
  `supabase/seed.sql`, then paste it in the SQL editor. Both accounts must be registered first. Re-run it
  on the morning of a demo so the dates are fresh.
- Check for drift any time: `./scripts/check-deploy.sh`. Redeploy a function whenever its code
  or the `_shared/` files it imports change; a stale function keeps running the old code.

## Tests

```bash
cd src
npm run typecheck
npm run test:unit    # validators, dashboard maths, quiz scoring, etc.
npm run test:sql     # applies every migration to an in-memory Postgres and runs supabase/tests/*.sql
npm test             # all of the above except typecheck
```

`test:sql` uses PGlite with small stubs of Supabase's `auth` and `storage`, and skips the
`pg_cron` migration. After changing a policy, also paste the matching file from
`supabase/tests/` into the Supabase SQL editor; it rolls back and ends with "ALL ... PASSED".

## End-to-end tests

Automated checks against the **real Supabase project**, using a **dedicated test account**. Never use a real
student account: the tests create and delete data (everything they add has the course code prefix `E2E `).

One-time setup:

1. Register an account for tests (for example `e2e-test@example.com`) and confirm its email if your project requires it.
2. Add its credentials to `src/.env` (git-ignored) next to the Supabase URL and anon key:
   ```
   E2E_EMAIL=e2e-test@example.com
   E2E_PASSWORD=a-long-random-password
   ```
3. `cd src && npx playwright install chromium` (downloads the browser once).

Run everything with one command:

```bash
cd src
npm run test:e2e              # functions script, then the browser test
npm run test:e2e:functions    # only the Edge Function script
npm run test:e2e:web          # only the Playwright test (starts `expo start --web` for you)
```

What it checks:

- **Browser (`src/e2e/web.spec.ts`):** log in, open Courses, add a course and see it listed; a wrong password stays on the login screen.
  Register is not automated because it would leave a new auth user behind on every run.
- **Edge Functions (`src/e2e/functions.e2e.mjs`):** login, then for `generate-plan`, `process-document` and `reschedule-session`
  the response codes for no token (401), empty body (400) and unknown id (404). It then adds a course and an exam, generates a plan,
  moves a session (200, or 422 if a rule rejects it), uploads a generated PDF, and waits for `process-document` (202) to reach READY with a 5-question quiz.
- The plan and PDF steps call the real LLM, so a run uses a few Groq requests and takes about a minute. If the project has no `LLM_*`
  secrets those steps are reported as SKIP.
- These tests are not part of `npm test` or CI because they need real credentials.

## Smoke test (two accounts)

The end-to-end tests above cover login, courses and the Edge Functions. Groups, notifications and the two-account
checks are still manual. Before a demo, with accounts A and B:

1. A: add a course, an exam, an assignment due tomorrow. Dashboard shows it; Alerts gets a
   deadline notification within 15 minutes.
2. A: Plan tab, generate a plan, reschedule one session onto another (rejected: overlap), mark one
   done, skip one, press Rebalance (the skipped one is rescheduled).
3. A: Lectures tab, upload a text PDF. It reaches READY; take the quiz. Upload a scanned PDF;
   it ends FAILED with a reason.
4. A: Groups tab, create a project, add B by email, create a task for B (needs 2 members).
   B: sees the project, gets an Alerts entry, sets the task to Done. A's progress updates.
5. B cannot see A's courses, documents or study sessions.

## Troubleshooting

- **`./scripts/setup.sh` fails in PowerShell:** run it from Git Bash, or `bash ./scripts/setup.sh`.
- **Plan or lecture calls fail:** check `supabase secrets list` shows the three `LLM_*` secrets and
  the functions are deployed (`./scripts/check-deploy.sh`).
- **Rebalance regenerates instead of rebalancing:** `generate-plan` is stale; redeploy it.
- **Reschedule says permission denied:** migration `0004` is applied but `reschedule-session` is not deployed.
- **`supabase login` says "non-TTY":** use `supabase login --token <token>`.
