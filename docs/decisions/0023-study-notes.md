# 23. Examples and definitions: written on request, saved per lecture

- **Status:** Proposed
- **Date:** 2027-01-02

## Context

The summary page needs examples and definitions from the lecture. The summary is 100-300 words of
prose, so taking them from it would repeat its sentences and usually find no examples.

## Decision

A new `study-notes` Edge Function writes up to 5 examples and 8 definitions from up to 12,000
characters of the stored page text, only when the owner asks. The result is validated as a whole
(`_shared/validate-notes.ts`) and saved in `study_notes` (migration 0036). Each new request counts
against the 20 lecture runs per day. An empty list is a valid answer and its section is hidden.

## Consequences

- Lectures processed earlier get them too, and nothing is spent on a lecture nobody studies.
- A long lecture gives notes from only the start of each page.
- The items are not translated: the page hides them while a translation is shown.
- Validation checks shape and size; it cannot prove that an item is really in the lecture.
