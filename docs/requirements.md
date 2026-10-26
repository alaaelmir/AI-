# Requirements

> Draft SRS for the AI-Powered Student Companion. Derived from the README and the
> Lab 5 design (`Lab5_Design_StudentCompanion (1).docx`, `architecture.md`).
> FR-1 to FR-6 match the tags used in Lab 5. Targets and limits were agreed by
> the team. Priorities use MoSCoW.

## 1. Purpose and scope

University students juggle courses, deadlines, exams, lecture material and group
projects across many tools. The Student Companion is a web application that
puts these in one place and uses an LLM to turn upcoming exams into study plans
and lecture PDFs into summaries and quizzes.

**In scope (v1):** web app, accounts, academic tracking, study plans, PDF
summaries/quizzes, group-project tasks, dashboard, reminders.

**Out of scope (v1):** native mobile apps, LMS integration, real-time chat,
offline mode.

## 2. Users and roles

| Role | Description |
| --- | --- |
| Student | Registered user. Manages own courses, plans, documents. Can be member of group projects. |
| Group member | A Student who belongs to a group project; can view the project and update tasks assigned to them. |
| Project owner | The Student who created a group project; can add members and assign tasks. |
| System (worker/scheduler) | Non-human actor: processes PDFs, calls the LLM, sends reminders. |

There is no admin role in v1.

## 3. Functional requirements

### FR-6 Authentication and accounts (Must)

| ID | Requirement |
| --- | --- |
| FR-6.1 | A visitor can register with email, name and password. |
| FR-6.2 | The system rejects duplicate emails and weak passwords. |
| FR-6.3 | A student can log in and out; login issues a JWT with refresh. |
| FR-6.4 | Passwords are stored only as salted hashes. |
| FR-6.5 | A student can view and update their profile. |
| FR-6.6 | A student can access only their own data and projects they belong to. |

### FR-1 Academic management (Must)

| ID | Requirement |
| --- | --- |
| FR-1.1 | A student can create, edit, archive and list courses (code, name, semester). |
| FR-1.2 | A student can create, edit, delete assignments (title, due date, weight, estimated hours) under a course. |
| FR-1.3 | A student can create, edit, delete exams (title, date, duration, topics) under a course. |
| FR-1.4 | A student can mark an item complete; the system shows status, overdue flag and days remaining. |
| FR-1.5 | A student can log hours worked on an assignment. |
| FR-1.6 | A student can list upcoming items across courses, sorted by due date. |
| FR-1.7 | The system sends a reminder before an item's due date (Should). |

### FR-2 Study plan generation (Must)

| ID | Requirement |
| --- | --- |
| FR-2.1 | A student can select upcoming exams and enter weekly availability. |
| FR-2.2 | The system generates a study plan of dated sessions (topic, start, duration) covering the selected exams before their dates. |
| FR-2.3 | If no upcoming exams exist, the system returns a clear `NoUpcomingExams` error and creates no plan. |
| FR-2.4 | Sessions never fall outside the entered availability and never after the exam date. |
| FR-2.5 | A student can view the plan by day in a calendar. |
| FR-2.6 | A student can mark a session complete or reschedule it. |
| FR-2.7 | A student can trigger a rebalance; remaining sessions are redistributed over remaining time (Should). |
| FR-2.8 | Scheduling strategy is replaceable without changing the controller/API. |

### FR-3 Lecture assistance (Must)

| ID | Requirement |
| --- | --- |
| FR-3.1 | A student can upload a PDF to a course. |
| FR-3.2 | The system validates file type and size before accepting. |
| FR-3.3 | Upload returns immediately (accepted) with a document ID; processing runs in the background. |
| FR-3.4 | Document status is one of `PROCESSING`, `READY`, `FAILED`, and is visible to the student. |
| FR-3.5 | On success the system produces a summary and a quiz (multiple choice questions with options and a correct answer). |
| FR-3.6 | Unreadable or scanned PDFs end as `FAILED` with a student-visible reason. |
| FR-3.7 | LLM timeouts/errors are retried with back-off up to 3 attempts, then `FAILED`. |
| FR-3.8 | Malformed LLM output is rejected by schema validation and treated as a failure, never shown as a result. |
| FR-3.9 | A student can take the quiz, submit answers and see the score and correct answers. |
| FR-3.10 | A student can export a summary (Could). |
| FR-3.11 | A student can delete a document and its generated results. |

### FR-4 Group projects (Should)

| ID | Requirement |
| --- | --- |
| FR-4.1 | A student can create a group project (title, deadline), optionally linked to a course. |
| FR-4.2 | The owner can add members; a project has at least two members. |
| FR-4.3 | Members can create tasks (description, due date) and assign each to at most one member. |
| FR-4.4 | The assignee or owner can update task status (`TODO`, `IN_PROGRESS`, `DONE`). |
| FR-4.5 | The system computes project progress from task statuses. |
| FR-4.6 | An assignee is notified when a task is assigned to them. |

### FR-5 Dashboard (Should)

| ID | Requirement |
| --- | --- |
| FR-5.1 | The dashboard shows upcoming deadlines for the next N days. |
| FR-5.2 | It shows workload (hours planned per week) and completion progress. |
| FR-5.3 | It shows today's study sessions and group tasks assigned to the student. |
| FR-5.4 | It highlights overdue items. |

## 4. Use cases (key)

| ID | Use case | FR | Priority |
| --- | --- | --- | --- |
| UC-1 | Register and log in | FR-6 | Must |
| UC-2 | Generate study plan for upcoming exams | FR-2 | Must |
| UC-3 | Add course, assignment or exam | FR-1 | Must |
| UC-4 | View dashboard | FR-5 | Should |
| UC-5 | Upload lecture PDF and generate summary and quiz | FR-3 | Must |
| UC-6 | Take quiz | FR-3 | Must |
| UC-7 | Create group project and assign tasks | FR-4 | Should |

Flows for UC-2 and UC-5 are in [architecture.md](architecture.md) and the sequence diagrams in `docs/`.

## 5. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-1 | Performance | Standard API reads respond within 500 ms at the 95th percentile at expected load (~100 concurrent users). |
| NFR-2 | Performance | Upload requests return within 2 s regardless of PDF processing time. |
| NFR-3 | Performance | A typical 20-page PDF reaches `READY` or `FAILED` within 2 minutes. |
| NFR-4 | Security | All traffic over HTTPS; passwords hashed (bcrypt/argon2); JWTs expire. |
| NFR-5 | Security | All inputs validated; queries parameterized; per-user authorization on every protected endpoint. |
| NFR-6 | Security | Secrets live in environment variables, never in the repo. |
| NFR-7 | Privacy | Lecture content is sent only to the configured LLM provider, is not logged in full, and is deleted when the student deletes the document. Provider retention terms reviewed before choosing. |
| NFR-8 | Reliability | Failed jobs never leave a document stuck in `PROCESSING`; each job ends `READY` or `FAILED`. |
| NFR-9 | Portability | LLM provider swappable by changing only the AI service adapter. |
| NFR-10 | Usability | Core flows (add item, generate plan, upload PDF) usable on desktop and phone browsers; WCAG 2.1 AA as a target (Could). |
| NFR-11 | Maintainability | Modules own their logic; DB access only via repositories; new features include tests. |
| NFR-12 | Cost | LLM spend bounded by per-user rate limit and max pages per document. |
| NFR-13 | Availability | Best-effort for a student project; no formal SLA. |

## 6. Data requirements

Entities and relationships are defined in [architecture.md §4](architecture.md): User, Course, AcademicItem (Assignment, Exam), StudyPlan, StudySession, LectureDocument, Summary, Quiz, Question, GroupProject, Task, Notification.

## 7. External interfaces

| System | Purpose | Status |
| --- | --- | --- |
| LLM API | Summaries and quizzes | Provider not chosen |
| Object storage | Lecture PDFs | Provider not chosen |
| Email / push service | Reminders | Provider not chosen |
| PostgreSQL (e.g. Supabase) | Persistence | Hosting not chosen |

## 8. Constraints and assumptions

- One-semester timeline, team of three, Scrum with two-week sprints.
- Proposed stack: Next.js/React, Node.js + Express, PostgreSQL (see `AI_CONTEXT.md`).
- Students have a modern browser and internet access.
- Lecture PDFs contain extractable text; scanned PDFs are not supported in v1.
- LLM output quality varies; summaries and quizzes are study aids, not authoritative.

## 9. Open questions

1. Is the LLM involved in study-plan scheduling or only in document features?
2. Upload limits (size, pages) and whether OCR is wanted.
3. Group-project roles: owner only, or all members equal?
4. Reminder channel: email, push, or in-app only?
5. Which LLM provider, given privacy and cost?
6. Map these FR/UC IDs to the formal SRS from Lab 2/3 if it exists.

## 10. Traceability

| FR | Architecture module | Use case |
| --- | --- | --- |
| FR-1 | Academic management | UC-3 |
| FR-2 | Study plan generator | UC-2 |
| FR-3 | Document processing, worker, AI adapter | UC-5, UC-6 |
| FR-4 | Group project module, notification scheduler | UC-7 |
| FR-5 | Dashboard and analytics | UC-4 |
| FR-6 | Authentication | UC-1 |
