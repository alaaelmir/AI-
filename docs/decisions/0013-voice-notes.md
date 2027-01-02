# 13. Voice recordings to notes: short recordings, Groq Whisper, audio deleted after transcription

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

Students want to record or upload lecture audio and get notes and a summary (#113). The issue asks
for a feasibility check first. We run on free plans: Groq for the models, Supabase for storage and
Edge Functions.

Limits read from the providers' pages on 2027-01-01:

| What | Limit | Source |
| --- | --- | --- |
| Groq transcription, file size | 25 MB on the free tier, 100 MB on the dev tier; a `url` parameter takes larger files, size not stated | [speech-to-text](https://console.groq.com/docs/speech-to-text) |
| Groq transcription, formats | `flac`, `mp3`, `mp4`, `mpeg`, `mpga`, `m4a`, `ogg`, `wav`, `webm` | same page |
| Groq Whisper rate limits, whole organization | 10 requests/min, 100 requests/day, 1.8K audio seconds/hour, 7.2K audio seconds/day | [rate-limits](https://console.groq.com/docs/rate-limits) |
| Edge Function, free plan | 256 MB memory, 2 s CPU, 150 s wall clock, background work included | [functions/limits](https://supabase.com/docs/guides/functions/limits) |
| Storage, free plan | 50 MB per file, 1 GB in total | [pricing](https://supabase.com/pricing) |

What follows from them:

- The team can transcribe about **30 minutes of audio an hour and 2 hours a day**. A full one-hour
  lecture in one request is over the hourly limit.
- An Edge Function cannot cut or convert audio within 2 s of CPU, so there is no chunking.
- At 48 kbit/s mono, 30 minutes is about 11 MB. At 128 kbit/s it is about 29 MB, which is too big.
- The notes model takes at most 18,000 characters here (#89). Speech at about 150 words a minute
  fills that in about 20 minutes.

Not verified: the rate-limit page does not clearly say whether that table is the free plan, so check
the account's limits page. Nothing was measured: no audio was sent to Groq.

## Decision

- One recording is at most **30 minutes and 25 MB**. A student gets 2 recordings per rolling 24 hours.
- The app is a web app today, so recording uses the browser's `MediaRecorder` (mono, 48 kbit/s) and
  needs no new dependency. Uploading an audio file uses `expo-document-picker`, already installed.
  Recording in a native app is left for later.
- A consent notice comes before recording or uploading: the student confirms that the lecturer and
  the people recorded agreed.
- Audio goes to a new private Storage bucket. A new `process-recording` Edge Function answers 202,
  gives Groq a short-lived signed URL (so the function never loads the audio), and transcribes with
  `whisper-large-v3-turbo`.
- The transcript is stored like lecture page text (ADR 0009), so notes, summary, quiz and chat can
  reuse what exists for PDFs.
- **Audio is deleted as soon as the transcript is saved.** If transcription fails it is kept for a
  retry, and the student can delete it at any time.
- Notes and summary are made from up to 18,000 characters taken evenly across the transcript. The
  screen says so when a transcript is longer.

## Consequences

- Most lectures are longer than 30 minutes. A student records them in parts or not at all.
- The whole team gets about four 30-minute recordings a day. This fits a demo, not real use.
- Notes of a recording over about 20 minutes skip some of what was said.
- Students cannot replay the audio after it is transcribed.
- Audio goes to Groq in the US and may be kept up to 30 days unless Zero Data Retention is on (see
  [groq-data-retention.md](../groq-data-retention.md)). It was turned on on 2027-01-01 (#192).
- Lifting the limits means a paid Groq plan, and splitting audio needs the worker of ADR 0005.

## Amendment

The app no longer offers recording or audio upload. The function, bucket and stored lectures are unchanged, so this can be reversed in the client.
