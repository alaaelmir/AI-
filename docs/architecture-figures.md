# Architecture figures

> The Lab 5 design figures, in one place. They show the **post-MVP design**
> (Next.js + Express + worker), not the built MVP. The MVP as built is in
> [architecture.md](architecture.md); where a figure disagrees with it, that
> file wins. Source: `Lab5.docx` at the repo root.

## Figure 1. Component / architecture

![Figure 1: component and architecture diagram](figure-1-architecture.png)

MVP difference: Next.js, Express, the worker, local storage and email/push are not built.

## Figure 2a. Classes: academic items and study plans

![Figure 2a: class diagram for academic items and study plans](figure-2a-class-academic.png)

MVP difference: no `StudyPlan`, `SchedulingStrategy`, `AcademicItemFactory` or `AcademicItem` hierarchy; no `semester`; no `getReadiness()`.

## Figure 2b. Classes: lectures and group projects

![Figure 2b: class diagram for lectures and group projects](figure-2b-class-lectures-groups.png)

MVP difference: `Summary`, `Quiz` and `Question` are columns on `documents`; no `semester` or `difficulty`.

## Figure 3. Sequence: generate a study plan (UC-2)

![Figure 3: sequence diagram for generating a study plan](figure-3-sequence-study-plan.png)

MVP difference: the LLM plus validator replaces the strategy; `generate-plan` replaces `POST /study-plans`; `NoUpcomingExams` is 422, not 400.

## Figure 4. Sequence: upload a lecture PDF (UC-5)

![Figure 4: sequence diagram for uploading a lecture PDF](figure-4-sequence-lecture-pdf.png)

MVP difference: no queue, worker or separate parser; the file is stored before it is validated. Limits, 202 and retries are as drawn.
