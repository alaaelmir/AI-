# 16. Translations: stored text only, cached, French and Arabic

- **Status:** Proposed
- **Date:** 2027-01-01

## Context

Students want summaries and explanations in their preferred language (#112). Groq's quota is small
and shared (#89).

## Decision

A new `translate-text` Edge Function translates a lecture's summary or one saved quiz explanation
into French or Arabic. It reads the source from the database, so it cannot be used to translate
arbitrary text. Each translation is saved in `translations` and served from there afterwards. A new
one counts against the 20 lecture runs per day. The chosen language is kept in the account's user
metadata, like the name.

## Consequences

- One call per lecture, text and language; switching back to the original costs nothing.
- Another language needs a code change and a new migration (the table lists the allowed ones).
- The quiz, flashcards and chat are not translated.
- Amended 2027-01-02: a summary opens in its original language and is translated only when the
  student picks a language; the choice is no longer kept on the account.
- Amended 2027-01-02: quiz explanations are no longer translated in the app. The saved language
  choice turned them French or Arabic under an English quiz.
- The reply is checked for shape, length and, for Arabic, script. Nothing checks that the
  translation is accurate.
