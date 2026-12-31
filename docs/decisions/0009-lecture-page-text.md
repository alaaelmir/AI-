# 9. Store the text of each lecture page

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

Chat about a lecture (#108) has to send only the relevant pages to the model and
cite pages that exist. ADR 8 extracts the PDF text, merges it and throws it away.

## Decision

- New table `document_pages` (document, page number, text), one row per PDF page.
  Blank pages are kept as empty text so numbering matches the PDF.
- Only `process-document` writes it, with the service role. The owner can read it.
  Rows are deleted with the document.
- A new run saves the pages before the document becomes `READY`.
- Lectures processed earlier are filled in when their owner opens them: the
  function extracts and saves the pages only. No LLM call, no daily-limit slot,
  and summary, quiz and status stay as they are.

## Consequences

- Full lecture text is now stored in our database, not only the file.
- A `READY` lecture can briefly, or after a failed save, have no pages. Anything
  that reads pages must handle that.
- The backfill has no rate limit. It costs one PDF parse, and stops once the
  pages exist.
- A lecture that is never opened again has no pages.
