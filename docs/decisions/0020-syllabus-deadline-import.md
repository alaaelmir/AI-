# 20. Import deadlines from the course syllabus

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Typing every deadline by hand is slow (#92). A course can hold a pasted syllabus (#81).
A model asked for dates will fill in a missing year, and the student may not notice.

## Decision

A new `extract-deadlines` Edge Function asks the model only which passages are exams or
assignments, with a title and an exact quote. Code checks that the quote is in the syllabus
and reads the date and weight from it. A date without day, month and year, or one that can be
read two ways, is left empty. The app saves only what the student confirms. A run counts
against the 20 AI runs per day.

## Consequences

- A guessed date cannot reach the app.
- Dates written in other ways (no year on the line, languages other than English and French)
  are left empty and must be typed.
- The quote must be exact, so a model that rewrites it fails the run and the student retries.
- Titles and types still come from the model and need the student's review.
