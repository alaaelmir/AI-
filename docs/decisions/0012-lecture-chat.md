# 12. Chat about a lecture: keyword page search, nothing stored

- **Status:** Proposed
- **Date:** 2026-12-31

## Context

Students want to ask questions about a lecture (#108). Page text is stored (ADR 0009). Groq allows
8,000 tokens per minute and 100 requests per day for the whole team (#89), and offers no embeddings.

## Decision

A new `ask-lecture` Edge Function picks up to 8,000 characters of the pages that share words with
the question and sends only those. The reply must cite pages that were sent, or say the lecture
does not cover the question; anything else is rejected. A student gets 10 questions per rolling
24 hours, counted in `chat_messages`, separate from the lecture runs. The conversation is not
stored: the app sends the last two exchanges for follow-ups.

**Amended 2027-01-02.** The summary is sent with the pages, because keyword matching found no page
for questions such as "What are the key concepts?" and the student was told the lecture did not cover
them. A question that matches no page now sends a piece of every page, and the model decides. An
answer taken from the summary cites no page.

## Consequences

- No vector store, no new dependency, and no chat text to protect or delete.
- A question the lecture does not cover now uses one of the 10 questions and one model request.
- In a long lecture only the start of each page is sent for a general question.
- A cited page is one the model was given; that does not prove the answer is right.
- The model may invent an example or analogy to illustrate the pages, so an example is not a quote
  from the lecture.
- The free tier serves about two questions a minute for the whole team (an estimate).
- The chat is gone when the student leaves the lecture.
- Update 2027-01-02: the model is asked for Markdown study notes, which the app lays out itself (`lib/answer-blocks.ts`). The words of the suggested questions no longer select pages.
