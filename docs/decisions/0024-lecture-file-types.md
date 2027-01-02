# 24. Lecture files: several formats, no page limit

- **Status:** Accepted
- **Date:** 2027-01-02
- **Amends:** #8 (upload limits)

## Context

Students have Word documents and slide decks, and lectures longer than 40 pages.

## Decision

- Formats: PDF (`unpdf`, as before), DOCX, DOC, PPTX, PPT, TXT and Markdown. The other readers are
  our own (`_shared/extract.ts`), with no new dependency. The extension of the storage path picks
  the reader, and the content is checked.
- Each format becomes the same `document_pages` rows (pages, slides, or sections of about 3,000
  characters), so every AI feature works unchanged on them.
- No page limit. Size limit 25 MB: `EXPO_PUBLIC_MAX_UPLOAD_MB` in the app and the `MAX_UPLOAD_MB`
  function secret (keep them equal), under the 50 MB ceiling of the bucket.
- The model cannot be given a long lecture in full within the shared token quota. Summaries,
  quizzes, flashcards and exams take passages spread across it; Study Buddy picks the pages that
  match the question from all of it.

## Consequences

- Not read: scanned pages, text inside pictures, charts, SmartArt, and Word headers, footers and
  footnotes. DOC gives no heading marks; PPT gives no speaker notes or table layout.
- Edge Functions have CPU and memory limits: a very large PDF may still fail to process. A job
  worker (ADR 5) would remove that.
- Summarizing every part of a long lecture (chunk, then combine) needs a higher token quota and
  a worker.
