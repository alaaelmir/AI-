# Development process and requirements history

How the team worked (a lightweight, Scrum-inspired Agile process) and how the
requirements changed over time. Everything here is taken from the repository
history (`git log`, 28 merged pull requests, `docs/CHANGELOG.md`, the ADRs and
earlier versions of `docs/requirements.md`). Dates are commit dates.

The current requirements are in [requirements.md](requirements.md). This file
explains how they got there.

## 1. Why Agile (Scrum-inspired)

Lab 5 chose Scrum over Waterfall for two reasons: the project mixes ordinary
CRUD features (courses, deadlines, tasks) with AI features whose prompts and
output rules need iteration, and requirements were expected to change as the
team learned. That is what happened: the stack, the way study plans are made,
and the MVP scope all changed after the first design (section 3).

We used Scrum's ideas in a small form for a three-person team over about four
weeks (2026-10-05 to 2026-11-03):

| Scrum idea | What we did | Evidence |
| --- | --- | --- |
| Prioritised backlog | Requirements with MoSCoW priority (Must / Should / Could) and an "MVP vs later" table | `requirements.md` §3, §11 |
| Small increments | One feature, one branch, one pull request, merged into a working `main` | 28 merged PRs; branch names `feat/`, `fix/`, `docs/` |
| Definition of done | Typecheck and tests pass (CI), docs and changelog updated in the same PR | `CONTRIBUTING.md`, `.github/workflows`, PR template |
| Inspect and adapt | Requirements and design re-checked against the code after each increment; differences written down | `requirements.md` §12, PRs #20, #22, #24 |
| Recorded decisions | Architecture Decision Records; a superseded decision stays in the repo with its status changed | `docs/decisions/` (8 ADRs) |
| Working software first | An Expo app with Supabase backend, shipped feature by feature, with unit and SQL tests | `src/`, `supabase/` |

## 2. Iterations

| Iteration | Dates | Goal | Delivered |
| --- | --- | --- | --- |
| 0. Setup and design | 10-05 to 10-26 | Project template, design, first requirements | README, architecture file and diagrams (Lab 5 design), ADR 0001, first `requirements.md` |
| 1. MVP core | 10-26 to 10-30 | Something that runs | Requirements v2 (closed questions, concrete limits); ADR 0007 (Expo + Supabase + LLM plans); Expo app with login, courses, exams and assignments, Upcoming list; `generate-plan` Edge Function with validator; Plan tab (PRs #2 to #4) |
| 2. Feature breadth | 10-30 to 10-31 | Cover the remaining Must and Should requirements | Dashboard, profile, edit/delete/archive, hours log (#5); lecture PDF summary and quiz, ADR 0008 (#6); server-side reschedule and CI (#7); plan rebalance (#8); group projects (#9); in-app notifications (#10); SQL tests in CI and deploy-drift check (#11); backend review fixes (#12). At the end: 44 unit tests and 61 SQL assertions passing |
| 3. Align documents with the build | 11-01 to 11-02 | Make the documents tell the truth about the built app | Requirements v3 rewritten as built (#13, #15 to #17, #20, #22); architecture file restored with MVP diagrams (#19, #21); UI design (#14); Lab 5 annotated with 7 tracked changes (#24); Lab 3 deliverable (#25, #27) |
| 4. Fix from testing | 11-03 | Repair a defect found when running the app | Study plan generation failed because the reasoning model did not return usable JSON. Fixed with a longer reply limit, a second try that includes the validation error, and a visible reason on the Plan screen (#28) |

## 3. How the requirements changed

Requirements went through three recorded versions of `docs/requirements.md`:

| Version | Date | Commit | Nature |
| --- | --- | --- | --- |
| v1 | 2026-10-26 | `e5dbca5` | Draft SRS derived from the README and the Lab 5 design |
| v2 | 2026-10-29 | `d6ccc90` | "SRS of record": closed open questions, concrete limits, MVP vs v1 split |
| v3 | 2026-11-01 | `e6e9569` | Rewritten to match the built Supabase / Expo app; status table added |
| v3.1, v3.2 | 2026-11-02 | `3bd1639`, `4329e2a` | Small corrections after re-checking against the code |

### 3.1 Changes in detail

| # | Area | Before | After | Why | Where recorded |
| --- | --- | --- | --- | --- | --- |
| 1 | Study plan source | Produced by code: a `SchedulingStrategy`, earliest-deadline-first (ADR 0004). "LLM-written study plans" were out of scope in v2 | Produced by an LLM (Groq), then accepted only if deterministic rules pass; otherwise rejected, never repaired (FR-2.9 to FR-2.11) | The MVP needed a visible AI feature. The validator bounds the risk that ADR 0004 raised (non-deterministic output) | ADR 0007; ADR 0004 marked superseded |
| 2 | Platform and stack | Web app: Next.js + Express + local PostgreSQL + worker (ADR 0003) | Expo (React Native, also runs in a browser) + Supabase (Postgres, Auth, Edge Functions) | Least complexity for a three-person team that needs a working MVP | ADR 0007; ADR 0003 marked superseded |
| 3 | Authentication | Own JWT (15 min access, 7 day refresh) and bcrypt (FR-6.3, FR-6.4, NFR-4) | Supabase Auth. The app has no password code and does not enforce those lifetimes | Follows from the stack change | `requirements.md` FR-6, §12 |
| 4 | Background work | Worker and job queue for PDFs and reminders (ADR 0005) | `process-document` Edge Function answers `202` and finishes after the response; `pg_cron` creates deadline notifications | No worker process in the Supabase design | ADR 0008 |
| 5 | Scope of the MVP | Group projects, reminders and rebalance were "v1, not MVP" | All built: group projects (FR-4), deadline reminders (FR-1.7), rebalance (FR-2.7) | Built in iteration 2 after the core MVP worked; requirements v3 re-labelled them MVP | `requirements.md` §11, §12 |
| 6 | Notifications | Appeared only inside FR-1.7, FR-4.6 and the document flow | New requirement group FR-7 with an Alerts tab: deadline, task assigned, document ready; no duplicates; created only by the server | The app needed one place to show them | `requirements.md` FR-7 |
| 7 | Study availability | Weekly windows `{weekday, start, end}`, 60-minute sessions | Weekly study hours (1 to 80), one daily window (default 08:00 to 22:00, local time), at most 3 hours per day, optional topics | Simpler input for the LLM plan; the validator checks every session against the window and caps (commit "Fixed: study plan rules", 10-30) | FR-2.1, FR-2.4, FR-2.10 |
| 8 | Plan reliability | Plan could be rejected | Up to 2 attempts; if none passes, `PlanGenerationFailed` and nothing changes. Replacement is one database transaction | Reasoning model sometimes returned unusable JSON (found when running the app) | FR-2.11; PR #28 |
| 9 | Reschedule | "Within remaining availability and before the exam" | Checked on the server: future, before the exam, inside the window, no overlap, 3 h/day, weekly hours; clients cannot write the start time | Review finding: rules must not live in the client | FR-2.6; PRs #7, #12 |
| 10 | Lecture PDFs | Generic "validate file type and size" | PDF only, 10 MB, 40 pages; 5 questions with 4 options each; under 200 characters of text means `FAILED`; retry with back-off; 20 runs per student per 24 hours | Closed question list and cost control | FR-3, FR-3.12, NFR-12, §9 |
| 11 | Group projects | Owner adds members | Owner can also remove members (not themselves) and delete tasks or the project (FR-4.7 added) | Found when re-checking requirements against the code | FR-4.2, FR-4.7; PR #22 |
| 12 | Replaceable scheduling strategy (FR-2.8) | Should | Could; not built | Follows from change 1 | FR-2.8, §12 |
| 13 | Items dropped or deferred | Course semester (FR-1.1); summary export (FR-3.10) | Semester is still not stored. Summary export is built: Markdown or plain text from a READY lecture | Export was a Could item and is now in the app | FR-1.1, FR-3.10, §12 |

### 3.2 Requirements that did not change

Accounts and per-user data isolation (row-level security on every table), course
and deadline tracking, the exam / assignment model, the dashboard widgets, and
the rule that AI output is validated and never shown unchecked. These stayed
stable across all versions.

### 3.3 Lab 3 review (11-02)

A self-review of the 32 requirement candidates found five problems, all fixed
in the Lab 3 deliverable (`assignments/Lab3-Requirements.docx`):

1. Wording named internal pieces (`validate.ts`, `pg_cron`). Rewritten to describe
   behaviour only.
2. FR-07 said the Upcoming list shows open items only; the app also lists done
   items last. Requirement kept, gap recorded.
3. FR-6.3 quoted token lifetimes the app does not enforce. Numbers removed.
4. NFR-01 and NFR-02 had never been measured. Note added.
5. FR-3.2 mixed what the student sees with internal checks. Reduced to the
   visible rule.

## 4. How design and requirements stay in step

- **ADRs.** A changed decision gets a new ADR, and the old one is marked
  *Superseded by #n* instead of being deleted (ADR 0003 and 0004 by ADR 0007).
- **Changelog.** `docs/CHANGELOG.md` records every behaviour change, in the same
  pull request as the change.
- **Status table.** `requirements.md` §12 lists, per requirement, Done, Partial
  or Not built, checked against the code on 2026-11-02. It states that the app
  was not run for that check and which parts have automated tests.
- **Lab 5 as the baseline.** The original design is kept in `assignments/Lab5.docx`
  with tracked changes where the built MVP differs. If a figure and the markdown
  disagree, the markdown wins (`architecture.md` §8).
