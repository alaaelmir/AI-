# Changelog

All notable changes to this project. Newest at the top. Keep entries short and
human — one line per change. Based on [Keep a Changelog](https://keepachangelog.com).

Categories: **Added**, **Changed**, **Fixed**, **Removed**.

## [Unreleased]

### Added
- The focus timer can be for an open assignment: the time focused is added to its logged hours (migration 0037).

### Changed
- Plan has the same layout as Upcoming: counts, then sessions by day, with the focus timer, busy times and streak card beside them. The exam and overdue filters are gone; overdue sessions are counted and outlined.
- The focus timer is a card with an animated studying robot, a progress ring, reset and skip buttons, and Pomodoro, Deep Focus and Custom modes. Skipped minutes are not counted as studied. Its yellow outline glows while focusing. Past sessions are behind a History button.
- Flashcards: the deck shows how many cards are due, learning and mastered, the next review date is clearer, studying has a smoother card flip and larger rating buttons, and each rating says when it was saved. The Edit cards list is compact, with numbered cards and small Edit and Delete buttons.
- Quiz: clearer progress and question buttons, larger question text, clearer disabled buttons, a "Saving your score" state, and a results view with correct and incorrect totals and a Review answers button. A score reply that arrives after a retake is now ignored.
- Share: the email field and button form one control, people with access show as profile rows with initials, and removing access asks in a dialog that names the person.
- Study Buddy: suggestions send at once, answers are laid out as study notes with follow-up buttons, Shift+Enter adds a line, and a failed question can be retried. Formatted answers need the updated `ask-lecture` function.

### Changed
- The lecture Summary is easier to read: a centred text column, clearer sections, a contents list that stays in view (a one-line bar on phones), and the three languages grouped as one control.

### Changed
- The Lectures page has a new layout: title beside the upload button, a search bar with an icon, clearer lecture cards and a shorter upload panel in two steps. It fits phones and tablets.

### Added
- Lectures can be Word (.docx, .doc), PowerPoint (.pptx, .ppt), plain text or Markdown files as well as PDF (ADR 0024). Needs migration 0039 and the updated functions.
- The 40-page limit is gone and files can be 25 MB. A long lecture is stored in full; Study Buddy searches all of it, while summaries, quizzes, flashcards and exams use parts from across it.

### Changed
- Upcoming shows exam, assignment and due-this-week counts under the title, then the filters and every open exam and assignment. Save, edit, delete, hours and export still work.
- Profile has Overview and Settings tabs. Overview shows the student's XP, streak, weekly goal, badges and courses. Settings keeps name, photo, rewards, notifications, dark mode and log out. `#settings` opens the Settings tab.

### Removed
- Lecture recording and audio upload from the app (FR-3.20). Recordings already transcribed still open; the backend is unchanged.

### Fixed
- The upload form no longer keeps the last course selected, which could file a new lecture under the wrong course.
- Quiz explanations stay in the language of the quiz: the summary language choice no longer translates them, and the AI is told which language to write in (#126).
- Study Buddy no longer says a lecture does not cover questions such as "What are the key concepts?": it now also reads the summary, and sends pages even when no word matches (#108).
- Proposed assignment steps can no longer be dated before today.
- CI rejects a migration numbered at or below the latest on main, stops early if a Windows runner would use WSL, and cancels outdated runs of a PR (#195).
- When the shared AI rate limit is reached, the app says the service is busy and the run does not count against the daily limit (#204).
- Dark mode now covers the dashboard cards, course cards, study rooms, lecture tools, quiz choices and project members, which stayed light or unreadable (#196).
- Editing an exam in Upcoming no longer erases its weight. Exams now have a Weight field.
- Upcoming cards fill the screen width on a phone instead of running off the edge (#88).

### Changed
- The lecture page has tabs (Summary, Ask, Flashcards, Quiz, Share) instead of one long page, a narrower reading column and a summary split into paragraphs.
- Studying flashcards shows which card you are on, a progress bar and how many remain.
- The quiz shows one question at a time with Previous, Next and numbered buttons, asks before submitting, and ends on a results view with the percentage and each answer.
- Quiz results show the accuracy, topics to revise and a filterable question review, and can practice only the missed questions (not saved as an attempt).
- Study Buddy is a chat window with message bubbles, a typing indicator and the question box at the bottom.
- Flashcards open on one card with the number waiting and a Start studying button; studying adds card flip, Previous, Next, Shuffle and Edit cards.
- The summary has numbered collapsible sections, a clickable contents list and key concepts, reading progress and PDF export. It opens in its original language and is translated only on request.
- "Find examples & definitions" on the summary adds both as sections with contents links, written by the AI from the lecture (FR-3.24, migration 0036).
- The lecture page's five tabs share one width, alignment and spacing, with a clearer back button and header.
- The Share tab shows who has access (with confirmation before removing it), and checks the email before sharing.
- The dashboard shows the study streak: a flame with the day count beside the greeting, and a streak card with the week and a quote that changes on each visit under the copilot. It replaces the "Your progress" card and holds the XP, weekly goal and badges.
- The Performance card holds a green study hours card and a yellow quiz scores card, with clearer titles.
- The streak card moved to the Plan tab; the flame on the Dashboard opens it.
- A mock exam that cannot be made now says why.
- Calendar dots and bars match the card colours; assignments are yellow.
- The copilot hint fits on one line, and the small flame on the Dashboard is animated.
- Removed the "Next up" card from the dashboard: it repeated "Study today" and the calendar.
- The copilot has an animated robot, and on wide screens sits under Next up.
- The Lectures list is a library with search, filters, compact cards that open on click, a three-dot menu and a delete confirmation.
- Mock exams moved from the course page to a Mock Exam view on the Lectures page, and can cover all courses (migration 0038).
- Cards on the Lectures pages lift and gain a pastel blue edge under the mouse; no movement with reduced motion.
- The upload form has course cards, and a drag-and-drop area for PDFs.
- The lecture page uses pastel blue (#B9CDE9) as a second accent beside purple: borders, input outlines, hover and focus glow.
- New look: cream pages with pastel cards, a dark sidebar with section names and Log out, and a dashboard with the calendar and day timeline on the right.
- FR-6.3 accepts the Supabase Auth default session lifetimes (1-hour access token, single-use refresh token without expiry) and is marked Done (#194).
- Zero Data Retention was turned on in the Groq console on 2027-01-01; the retention review and NFR-7 status record it (#192).
- Upcoming improvements (#84 to #87) checked in a browser against a fake backend: new, edit, log hours and delete work with filters on (#88).
- Upcoming is grouped into Overdue, This week and Later with a count each, and overdue items have a small badge instead of red text (#87).
- Upcoming is at most 900px wide and centred, shows two columns on wide screens and one on narrow ones, with more compact cards (#86).
- The database now calculates the quiz score from the saved answers and the document's quiz; the app can no longer send its own. Earlier attempts are unchanged. Migration 0013 with SQL tests (#105).
- Scope: AI lecture chat, push notifications and read-only offline study material are now planned after the MVP (#108, #118, #121). None is built.

### Added
- Android app: a "Phone notifications" switch in Profile asks for permission, stores the phone's token and removes it on log-out. Adds `expo-notifications`, `expo-constants` and `expo-dev-client`. Not yet tried on a phone (#193, ADR 0017).
- Colours and spacing live in one light and dark theme. Profile has a dark mode switch, and both themes meet WCAG AA contrast (#125).
- The dashboard shows weekly study hours, latest quiz scores, course progress and weak topics, with empty states and labels a screen reader can read (#119).
- A student can share a lecture summary, quiz and flashcards with a classmate by email, and revoke that share. The original PDF is not shared. Migration 0034 with SQL tests (#124).
- A course shows the grade still needed on the remaining weighted work. Exams and assignments can store an optional weight and grade, and the weights do not have to add up to 100. Migration 0033 with SQL tests (#127).
- Emergency study mode: opt in on the Plan screen for up to 5 hours a day, with a 10 minute break between sessions. Planning and rescheduling both use it, and the study window still protects sleep. Migration 0031 with SQL tests (#110).
- Plan has a Week view (Monday to Sunday, with previous and next week) next to the list, and each day shows its study hours (#103).
- A course can start a mock exam from its ready lectures. Answers stay hidden until submit. Multiple choice and true/false are marked exactly; short-answer marks are AI estimates. Migration 0030 with SQL tests (#109, ADR 0021).
- Push notifications, server side only: `push_tokens` table, migration 0029 with SQL tests, and a `send-push` function with generic text. The app cannot register a phone yet (#118, ADR 0017).
- Plan shows how many sessions are done, with a progress bar (#101).
- Overdue Plan sessions show a banner with Reschedule overdue sessions (#100).
- Plan: filters for status (To do by default), course and exam, status badges with days remaining, the exam and course on every session card, and finished days collapsed (#94, #95, #96, #97, #99).
- Plan shows an "Up next" card for the next unfinished session, with Mark done. Today's day header is highlighted and the list scrolls to it when the screen opens (#98).
- Upcoming says "No items match these filters", with a button to clear them, when the filters hide everything (#85).
- Lecture recordings: record in the web app or upload audio (30 minutes, 25 MB, 2 a day) after confirming consent, and get a summary and quiz. The audio is deleted after transcription. New `process-recording` function and migration 0028 with SQL tests (#113, ADR 0013).
- Import exams and assignments from a course syllabus: review, edit and confirm before they are saved. New `extract-deadlines` function (#92, ADR 0020).
- Weak topics: new quiz questions carry a topic, and a course lists the topics you miss most with the lectures to revise (#93).
- Upcoming can be filtered by type, course and overdue or upcoming, with "Clear filters" (#84).
- Offline reading: the summary and flashcards of an opened lecture are kept on the device, read-only, and deleted on logout. A service worker lets the web app open without a connection (#121).
- Busy times: add weekly classes or work on the Plan screen. Generate, rebalance and reschedule keep sessions out of them, and they do not count toward study limits. Migration 0021 with SQL tests (#120).
- Reminders for an exam in the next 3 days, an unfinished study session and falling behind, and a switch in Profile for each notification type. Migration 0020 with SQL tests (#117).
- Study rewards: XP for finished sessions, deadlines, group tasks and lecture quizzes, with a streak, badges and a weekly goal on the Dashboard. The database awards the points once per event, and the student can switch rewards off in Profile. Migration 0019 with SQL tests (#116).
- Study Buddy: ask questions about a lecture and get answers with page numbers, 10 a day. New `ask-lecture` function and migration 0018 (#108, ADR 0012).
- "Export calendar" on the Upcoming tab downloads unfinished study sessions, open deadlines and your open group tasks as an `.ics` file (web only) (#128).
- A course has an optional syllabus (up to 4000 characters), edited in the course form and shown in the course detail. Summaries and quizzes do not use it yet. Migration 0017 with SQL tests (#81).
- After a quiz, a wrong answer has a button that explains the correct one. New `explain-answer` function and migration 0016 (#126, ADR 0011).
- The Dashboard starts with "Study today": up to five things to do first (today's sessions, overdue items, urgent exams and assignments), each with its reason (#90).
- Flashcards: a lecture can be turned into cards that the student studies with spaced repetition, rewords or deletes. New `generate-flashcards` function and migration 0015 (#91, ADR 0010).
- The database records when exams, assignments, study sessions and group tasks are completed (`completed_at`), and clears it when they are reopened. Rows finished earlier have no time. Migration 0014 with SQL tests (#107).
- The text of each lecture page is stored (`document_pages`, migration 0012, ADR 0009), readable only by its owner and deleted with the lecture. Older lectures are filled in when opened, without a new summary or quiz (#106).
- `generate-plan` allows 20 runs (generate and rebalance) per student per rolling 24 hours. Over the limit it returns `RateLimited` (429) and does not call the LLM; the Plan screen shows a daily-limit message. New `plan_jobs` table and `claim_plan_run` function (migration 0010) with SQL tests (#45).
- A finished lecture has a Save button. The student then chooses Markdown (.md) or plain text (.txt). The file name is the document title (#49).

### Fixed
- Study Buddy answered "give me an example" as not covered. It may now make up a simple example of what the pages say (#108).
- Long lectures went over the Groq per-minute token limit and ended `FAILED`. The model now gets at most 18,000 characters, taken from the start of every page (was the first 60,000) (#89).
- Upcoming lists only open exams and assignments, soonest due date first. Done items stay on the course page (#47).
- Polish pass (#62): Project errors show next to the invite or new-task form, and every delete confirm (project, task, member) has Cancel. Lectures use one term in empty states and limit messages. Tapping an alert opens the Upcoming, Groups or Lectures tab, and unread alerts carry a NEW label as well as colour. Course lecture rows open the lecture and show Processing, Ready or Failed instead of the raw status. Page titles and section headings have the header role. Reschedule shows its date format hint (other date fields already validate and hint).
- Sign-in and register show success in green and errors in red, and screen readers announce both. Enter in the password field submits, and the password field is named for the current or new password (#59).
- On a narrow screen the bottom tabs show section names, and text links, form fields and small controls are at least 44px (#60).
- Generate plan asks before it replaces unfinished sessions for the selected exams, and names how many will be replaced. The daily study window uses labelled earliest-start and latest-end hours (#61).
- Deploy skips a commit that is no longer the latest on `main`, so a CI run that finishes late cannot deploy older code over newer.
- On a phone-width browser the side rail becomes a bottom bar of 44px tabs, so Upcoming, Plan and Lectures keep the full width. Calendar month buttons are 44px (#52).
- Phone tabs show section names, text links and form fields are at least 44px, focused controls get a visible outline, and the page has a main landmark. Lighthouse accessibility on the login page is 100 (#52).
- Lists show a spinner until the first load finishes, so "Nothing upcoming" and "No courses yet" no longer flash and the add form no longer auto-opens early (Upcoming, Courses, Plan, Lectures, Groups, Notifications, Course, Project). Save, Add, Create, Move, Log hours and Add task are disabled while the request runs, so a double tap creates one record; a unit test covers the guard (#58).
- Screen readers get proper semantics: every touchable has a role, inputs have labels (sign-in and Profile now use labelled fields), and nav tabs, course chips, exam/assignment toggles, Plan exam chips, task status and assignee chips and quiz options expose their selected state. The done badges on Upcoming and Plan are labelled checkboxes. Courses: Edit and Archive are separate buttons beside the row, and Archive asks to confirm. A unit test fails if a new Pressable lacks a role or a TextInput lacks a label (#56).
- Failures are no longer silent or dead ends: Upcoming shows list errors (load, done, delete, log hours) outside the folded form with Retry; a failed session load and a failed Dashboard load show a friendly message with Retry; unread count and name keep their last value when a fetch fails (#57).
- Text contrast reaches WCAG AA 4.5:1: coral, muted grey, green, teal and chip colours are darker, and a unit test guards the ratios. Lecture quiz answers now carry text markers ("Selected", "Correct answer", "Your answer, wrong") instead of colour alone (#55).

### Changed
- CI runs on a self-hosted GitHub Actions runner instead of GitHub's machines. Runs wait while that machine is offline.
- CI runs only the real checks (app typecheck, unit tests, SQL tests, docs reminder); the unused template Node 20 and Python steps are removed (#32).
- Sidebar shows icons only and expands on hover to show section names; it floats over the page so nothing shifts.
- Dashboard simplified: greeting, month calendar (hover or tap a day to see its exams, assignments, study sessions and group tasks) and a short "Next up" list. Course chips, activity ring and profile card removed.
- Courses, Upcoming, Plan, Lectures and Groups forms fold behind one button and close on save or when the list is scrolled, so the list gets the screen.
- Form inputs (courses, upcoming, plan, group projects, project tasks and invites) have visible labels, examples and format hints; project task dates show an inline error.
- `supabase/seed.sql` now seeds a full demo: behind-schedule plan, a READY lecture with quiz, a group project with a teammate and tasks, and alerts. Set `v_email` and `v_email2` first.
- README getting-started now lists prerequisites, the Supabase backend step, and the PowerShell note; `setup.sh` points at `src/.env`.
- `Lab5.docx` references updated to `assignments/Lab5.docx`; README structure tree refreshed.
- `assignments/Lab5.docx` annotated with 7 tracked changes marking where the built MVP differs from the Lab 5 design (BaaS decision, Scrum justification, figure captions, Strategy pattern, section 2.4).

### Fixed
- Deploy drift check no longer flags unchanged functions as stale: the Supabase job checks out full git history, so `check-deploy.sh` sees when each function really changed (#37).
- Deploy pins Supabase CLI 2.84.2; `version: latest` failed with a GitHub API rate limit on the first run (#33).
- `scripts/update-structure.sh` lists tracked files only, so local `.env`, `.expo` and `.temp` no longer leak into the README tree.

### Added
- `npm run perf` in `src/` (`src/e2e/perf.mjs`): measures reads (p95), upload request time and a 20-page PDF reaching READY against the deployed project, and prints a table for `docs/requirements.md` 12.2. Method in `docs/setup.md`; results still to be recorded (#51).
- `docs/groq-data-retention.md`: review of Groq's data retention and training terms with source links; NFR-7 status updated. Outcome: acceptable for the MVP, enable Zero Data Retention before real use (#50).
- End-to-end tests (`npm run test:e2e` in `src/`): a Playwright test for login and add course on the web build, and a script that signs in as a dedicated test account and checks every Edge Function (401/400/404, generate-plan, reschedule-session, PDF to READY to quiz). Documented in `docs/setup.md`.
- CI/CD documented in `docs/setup.md` (pipeline, secrets and variables, manual deploy, rollback, Supabase URL settings); README links the live app; requirements NFR-4 status updated (#36).
- Deploy publishes the web app to GitHub Pages (https://alaaelmir.github.io/AI-/) after the Supabase deploy; `src/app.config.js` sets the `/AI-` base URL only when `EXPO_BASE_URL` is set, so local `expo start` is unchanged (#34).
- `.github/workflows/deploy.yml`: after CI passes on main, applies new migrations and deploys every Edge Function, then runs `check-deploy.sh`. Skips until the Supabase secrets are set (#31). Also restored 4 Changed entries lost in the #39 merge (#33).
- Courses have an optional professor and description (migration `0009`); the Lectures screen shows them.
- Course detail view: tap a course to see its full description, professor, deadlines, lectures and counts.
- `docs/process.md`: the Agile (Scrum-inspired) process, the project iterations, and a before/after table of how the requirements changed and why.
- `assignments/Lab3-Requirements.docx`: Lab 3 for this project (stakeholders, role-played elicitation log, 32 classified requirements, final "shall" statements, use case diagram with 2 detailed use cases, self-review log, draft SRS with Sections 4 and 5).
- `docs/architecture.md` restored (PR #18 had removed it), with the five Lab 5 `figure-*.png` images embedded in its "Lab 5 figures" section.
- Lab 5 figures added to `docs/` as `figure-*.png`, linked from `docs/architecture.md` with the MVP differences for each; docs now say they show the post-MVP design.
- `docs/architecture.md` rewritten for the built MVP (it had been deleted): component diagram, responsibilities, tables, UC-2 and UC-5 flows as built, Edge Function interface, and a table of every difference from the Lab 5 design.
- `docs/requirements.md` rewritten to match the built app: Supabase/Expo stack and LLM study plans (ADR 0007, 0008), all FR-1 to FR-6 built except FR-3.10 and FR-2.8, new FR-7 (notifications), the Edge Function error codes, and a §12 status table per requirement. Removed Express, Node worker, local-disk storage and bcrypt/JWT-lifetime claims the code does not have.
- Backend review fixes (migration `0008`): plan replacement is one transaction (`replace_study_sessions`; `generate-plan` returns `PlanChanged` on a parallel change), reschedule enforces the weekly hours and refuses to move a session that was just finished, lecture prompt-injection guard strips tags repeatedly and case-insensitively, the document rate limit records the run before counting, clients can no longer seed `claimed_at`, quiz attempts must match the quiz, and profile email follows the auth email. 16 new SQL assertions and 4 unit tests.
- `npm test` in `src/` now also runs the SQL tests on PGlite (new dev dependency `@electric-sql/pglite`), and CI runs them. `scripts/check-deploy.sh` reports migrations not applied and Edge Functions deployed before their code last changed. `.gitattributes` enforces LF. `docs/setup.md`, `CLAUDE.md` and `AI_CONTEXT.md` rewritten for the Expo + Supabase stack.
- In-app notifications (FR-1.7, FR-4.6, document ready): Alerts tab with unread badge and mark-read, triggers for task assigned (not for self-assigned) and document ready, deadline scan every 15 min via `pg_cron` for items due within 24 h (migrations `0006`, `0007`), and `supabase/tests/notifications_rls.sql` (17 assertions).
- Group projects (FR-4.1-4.5): Groups tab with create/members/tasks/status/progress, assigned tasks on the Dashboard (FR-5.3). Migration `0005` (profiles, projects, members, tasks with membership-based RLS, `add_project_member`), RLS test script `supabase/tests/projects_rls.sql` (28 assertions), 3 new node tests. The assignment notification (FR-4.6) waits for the notifications work.
- Plan rebalance (FR-2.7): `generate-plan` with `rebalance: true` redistributes unfinished sessions, including overdue ones, over the time left, keeping 80-100% of the owed minutes. The plan validator now also rejects overlapping sessions and counts finished/other-exam sessions toward the daily and weekly caps, for normal Generate too. 4 new node tests.
- Lecture PDFs: upload, background summary + 5-question quiz, take the quiz and see the score, delete, retry (FR-3). `process-document` Edge Function, migration `0003`, ADR 0008, new deps `expo-document-picker` and `unpdf`. 8 new node tests.
- Dashboard tab (7-day deadlines, overdue, today's sessions, weekly workload, progress), Profile tab, edit/delete/archive for courses and items, hours logging, exam duration/topics, assignment estimate/weight, day-grouped plan with reschedule (migration `0002`; 5 new node tests).
- MVP app: Expo client in `src/` (login, courses, exams/assignments, Upcoming list, Plan tab) and Supabase migration, `generate-plan` Edge Function, and plan validator in `supabase/`.
- ADR 0007: MVP uses Expo + Supabase, and an LLM (Groq) generates study plans. Plans now respect waking hours, a 3h daily cap, the student timezone, and optional topics.
- SRS of record in `docs/requirements.md` with MVP vs v1, closed questions, and concrete limits.
- Architecture REST list, enums, and infra choices aligned with Lab 5.
- ADRs 0002–0006 (monolith, stack, algorithmic study plans, jobs/storage/notifications, LLM adapter).
- Initial project scaffold from the CS 488 starter template.

### Fixed
- Study plan generation gives the model a longer reply and a second try that includes the validation error. The Plan screen shows that reason when generation still fails.

### Changed
- Requirements and design re-checked against the code: FR-2.6 weekly-hours rule applies when the client sends them, FR-4.2 owner cannot remove themselves, new FR-4.7 (owner deletes tasks or the project); `architecture.md` notes `course_label` and owner-only deletes; `AI_CONTEXT.md` no longer calls group projects and notifications post-MVP.
- `architecture.md` now has as-built mermaid diagrams for the data model (§4) and the UC-2 and UC-5 flows (§5); the Lab 5 figures stay as the post-MVP design.
- Docs matched to the code again: `requirements.md` FR-2.1 weekly-hours wording and the §12 note on what tests cover; `architecture.md` ADR 0002 reference and the Lectures tab id.
- `AI_CONTEXT.md`, `CLAUDE.md` and `docs/README.md` now describe the Supabase/Edge Function MVP (async work, storage, structure, guardrails, glossary) and mark the Express/worker/repository design as post-MVP.
- Home screen uses a side rail, course chips, upcoming cards, and a profile panel. The numbers are the student's own hours, open deadlines, and completion.
- Upcoming, Courses, Plan, Lectures, Groups, Alerts, and Profile use the same cream page, pastel chips, and coral buttons as the home screen.
- Side-rail icons match each page: home, calendar, book, checklist, lecture, people, and bell.
- MVP study plans are LLM-generated (ADR 0007), superseding ADR 0004 for the MVP. `CLAUDE.md` and `AI_CONTEXT.md` updated to match.
- README, `AI_CONTEXT.md`, setup, and `.env.example` now match the locked MVP design.
- Study plans are documented as algorithmic; the LLM is lecture summaries/quizzes only.

<!--
Example of a real entry once you start building:

## [Unreleased]

### Added
- Courses have an optional semester (e.g. `Fall 2026`, up to 40 characters), editable in the course form and shown in the course list and detail. Migration 0011 with SQL tests (#46).
- Study-partner matching by course (#12)

### Fixed
- Crash when the search box was empty (#15)
-->
