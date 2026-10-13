# Architecture

> This document carries forward the AI-powered Student Companion design from
> Lab 5. The stack and architecture are proposed design decisions, not a claim
> that the application has already been implemented.

## 1. Overview

The Student Companion is a web application for managing courses, assignments,
exams, deadlines, study plans, lecture materials, and group projects. The
proposed design is a layered, modular monolith: a web client calls a single
REST API, whose feature modules use a shared repository layer for relational
data. A background worker handles slow PDF extraction and LLM work, while a
notification scheduler handles reminders. Scrum with two-week sprints is the
proposed development methodology, allowing the team to iterate on AI features
and student feedback.

## 2. Component diagram

```mermaid
flowchart LR
    Student --> Web["Web client<br/>Next.js / React"]
    Web --> API["REST API<br/>Express"]

    API --> Auth["Authentication"]
    API --> Academic["Academic management"]
    API --> Plans["Study plan"]
    API --> Documents["Document processing"]
    API --> Projects["Group projects"]
    API --> Dashboard["Dashboard and analytics"]

    Auth --> Repositories["Repository layer"]
    Academic --> Repositories
    Plans --> Repositories
    Documents --> Repositories
    Projects --> Repositories
    Dashboard --> Repositories
    Repositories --> DB[("PostgreSQL<br/>hosted e.g. Supabase")]

    Documents --> Files[("Object storage<br/>lecture PDFs")]
    Documents --> Queue[["Background job queue"]]
    Queue --> Worker["Background worker"]
    Worker --> PDF["PDF text extraction"]
    Worker --> AI["AI service adapter"]
    AI --> LLM["External LLM API"]
    Worker --> Repositories

    Scheduler["Notification scheduler"] --> Repositories
    Scheduler --> Notify["External email / push service"]
```

The API layer is the single entry point for routing, input validation,
authentication/authorization, and error handling. Application modules own
feature-specific business logic and access persisted data through repositories.
PDF and LLM processing runs outside the request path; document uploads return
an accepted response while the job is processed. Deadline reminders are found
by the scheduler, and task-assignment or document-ready events can trigger
notifications or dashboard updates without coupling feature modules to those
consumers.

The external systems are the LLM API, object storage, and the selected email or
push service. The exact providers and queue implementation have not yet been
chosen.

### Component responsibilities

| Component | Responsibility |
| --- | --- |
| Web client | Dashboard, calendar, forms, PDF upload, quiz, and project-board screens; calls the REST API. |
| API layer | Routes requests, validates input, applies JWT authentication/authorization, and returns errors and responses. |
| Authentication module | Registration, login, password hashing, token issue/refresh, and user profiles. |
| Academic management module | CRUD and status tracking for courses, assignments, exams, and deadlines; queries upcoming items. |
| Study plan generator | Creates and rebalances study sessions using upcoming exams, topics, availability, and a scheduling strategy. |
| Document processing module | Validates PDF uploads, stores files, creates processing jobs, and exposes document results and status. |
| Job queue and background worker | Runs text extraction and LLM requests asynchronously, retries transient failures, and records job status. |
| AI service adapter | Builds prompts, calls an LLM through a provider-neutral interface, and validates structured output as summaries and quizzes. |
| Group project module | Manages projects, members, task assignment/status, and progress. |
| Dashboard and analytics module | Aggregates workload, progress, study-plan, and deadline data into dashboard views. |
| Notification scheduler | Finds approaching deadlines and task assignments and sends reminders through an external service. |
| Repository layer and relational database | Encapsulates data access and persists application entities with transactional integrity. |
| File storage | Stores uploaded lecture PDFs outside the relational database. |

## 3. Key modules

| Module | Responsibility | Proposed location |
| --- | --- | --- |
| Web client | Student-facing screens and API calls | Next.js / React application |
| API layer | REST endpoints, middleware, validation, and error handling | Express application |
| Authentication | Accounts, password hashing, and JWT lifecycle | Express application module |
| Academic management | Courses and academic items | Express application module |
| Study plan | Plan orchestration and scheduling strategies | Express application module |
| Document processing | Upload lifecycle, extraction jobs, summaries, and quizzes | Express application module |
| Group projects | Projects, membership, and tasks | Express application module |
| Dashboard and analytics | Workload and progress aggregation | Express application module |
| Repositories | Persistence interfaces and PostgreSQL data access | Data layer |
| Background worker | PDF extraction and AI job execution | Node.js worker process |
| Notification scheduler | Deadline/task reminders | Scheduled Node.js worker |

The code-level folder structure and framework choice are not yet established;
the locations above describe logical modules, not existing source paths.

## 4. Data model

The proposed relational model has the following core entities and relationships:

| Entity | Key data and behavior | Relationships |
| --- | --- | --- |
| User | `userId`, email, password hash, name; register, log in, update profile | Enrolls in courses; owns study plans; joins group projects; may be assigned tasks; receives notifications. |
| Course | `courseId`, code, name, semester; add items, list upcoming items, archive | Composes academic items and lecture documents; may be associated with group projects. |
| AcademicItem (abstract) | `itemId`, title, due date, status; mark complete, check overdue/days remaining | Belongs to a course; base type for Assignment and Exam. |
| Assignment | Weight and estimated hours; log progress | Extends AcademicItem. |
| Exam | Topics and duration; add topic, calculate readiness | Extends AcademicItem; a study plan can prepare for one or more exams. |
| StudyPlan | `planId`, start date, end date; generate, rebalance, list sessions by day | Owned by a User; composes StudySessions; uses a SchedulingStrategy. |
| StudySession | `sessionId`, topic, start time, duration, completion state; complete or reschedule | Composed by a StudyPlan. |
| LectureDocument | `docId`, file name/path, extracted text, processing status | Belongs to a Course; stored in object storage; has associated Summary and Quiz results. |
| Summary | `summaryId`, content, creation time; generate and export | Associated with a LectureDocument. |
| Quiz | `quizId`, difficulty; generate questions, accept answers, calculate score | Associated with a LectureDocument; composes Question entities. |
| Question | Question text, options, correct answer; check an answer | Composed by a Quiz. |
| GroupProject | `projectId`, title, deadline; manage members/tasks, calculate progress | May be associated with a Course; has two or more User members and composes Tasks. |
| Task | `taskId`, description, status, due date; assign and update status | Composed by a GroupProject; may have zero or one User assignee. |
| Notification | User, message, type, sent time; send | Created for academic-item or task events and delivered through the notification service. |

Assignment and Exam share deadline behavior through the abstract
AcademicItem; they are the only planned inheritance relationship. Other
relationships are associations or compositions. Scheduling behavior belongs
in strategies rather than in Exam. Question and Notification are included to
address the Lab 5 peer-review findings: a quiz's questions have their own
structure, and the notification component needs a corresponding domain model.

## 5. Key flows

### Generate a study plan (UC-2 / FR-2)

1. The student selects upcoming exams and weekly availability in the web client.
2. The client sends `POST /study-plans` with exam IDs and availability.
3. The controller authenticates the request and asks the StudyPlanService to
   generate a plan for that user.
4. The service loads the user's selected upcoming exams through ExamRepository.
   If there are no upcoming exams, the API returns `400 Bad Request` with a
   `NoUpcomingExams` error and the client explains the issue.
5. Otherwise, the service delegates session allocation to a scheduling
   strategy, then saves the plan and sessions through StudyPlanRepository.
6. The API returns `201 Created` with the plan; the client displays sessions
   in the calendar.

### Upload a lecture PDF and generate study material (UC-5 / FR-3)

1. The student selects a course and uploads a PDF using
   `POST /courses/{id}/documents`.
2. The API validates the file type and size. Document Processing stores the
   file, persists a `PROCESSING` document record, and enqueues a job.
3. The API returns `202 Accepted` with the document ID without waiting for
   extraction or LLM work.
4. A background worker extracts and chunks the PDF text, then calls the AI
   service adapter to request a summary and quiz.
5. The adapter validates the provider response and maps it to Summary, Quiz,
   and Question data. The worker persists the results and marks the document
   `READY`.
6. The client polls `GET /documents/{docId}/results` and displays the summary
   and interactive quiz when they are ready.

If extraction fails (for example, an unreadable or scanned PDF), the document
is marked `FAILED` and the student receives an error status. LLM errors and
timeouts are retried with back-off up to three attempts; after that, the job is
marked failed and the student is informed.

## 6. The AI-assisted component

The AI feature runs in the background worker, not in the development tools.
For a validated lecture PDF, the worker extracts and chunks its text. The
provider-neutral AI service adapter constructs prompts and sends the text and
generation instructions to the selected external LLM API. It validates the
structured response and converts it into Summary, Quiz, and Question records
before persistence. The provider/model and exact prompt format remain
undecided.

AI work is asynchronous so slow external calls do not block upload requests.
Transient LLM failures are retried with back-off up to three times; invalid
output or exhausted retries result in a visible failed document status rather
than a success-shaped result. Unreadable PDFs also fail with a student-visible
status. The adapter boundary is intended to allow the provider to change
without spreading provider-specific SDK types through application modules.

## 7. Known trade-offs / open questions

- The modular monolith keeps implementation and deployment manageable for a
  small team and one semester, but all modules deploy and scale together; their
  boundaries must be enforced by convention.
- Microservices were rejected as unnecessary operational overhead for the
  expected team size and load. A BaaS-only design was also rejected because
  the study-planning and document-processing workflows benefit from testable
  application services.
- The suggested stack is not finalized: choose Next.js or React, PostgreSQL
  hosting (including whether to use Supabase), a Redis- or database-backed
  job queue, a PDF extraction library, an LLM provider/model, and an email or
  push service.
- Confirm the FR identifiers and use-case IDs against the completed project
  SRS; the Lab 5 labels are derived from the feature list and may need mapping.
- Define upload size/type limits, scanned-PDF support, LLM privacy and retention
  requirements, rate limits, and cost controls before implementation.
- Native mobile apps, LMS integration, real-time chat, and offline mode are
  proposed out of scope for version 1.
