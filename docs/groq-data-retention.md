# Groq data retention review (NFR-7)

Review of what Groq does with the data our seven Edge Functions send it (`generate-plan` and
`process-document`, see ADR 0007 and 0008). Done for issue #50.

Read on 2026-12-02 from Groq's own pages. Groq can change them at any time, so re-check before a real launch.

## What we send to Groq

- `generate-plan`: exam titles, due dates and topics, and the student's weekly hours.
- `process-document`: the extracted text of a lecture PDF (capped by `MAX_PROMPT_CHARS`), with the course name, the student's syllabus and the titles and summaries of earlier lectures of that course inside the same cap (#82).
- `process-recording` (#113, ADR 0013): a signed link, valid for 5 minutes, to a lecture recording that Groq downloads and transcribes, then the transcript text capped like a PDF. Recordings contain voices, so ZDR matters more here. We delete our copy of the audio once the transcript is saved.
- Nothing is sent from the app itself. Only the five Edge Functions call Groq. `ask-lecture` sends the question, the last two exchanges and up to 8,000 characters of matching pages; none of the chat is stored. `explain-answer` sends one quiz question and up to 8,000 characters of the lecture text. `generate-flashcards` sends the stored lecture text, capped like `process-document`.
- We use only the chat completions and audio transcription endpoints. We do not use Batch or fine-tuning.

## What we store ourselves

The text of each lecture page is kept in our Supabase database (`document_pages`, ADR 0009), next to the PDF in
Storage. Only the owner can read it, and it is deleted with the document. This is not sent to Groq again.

## What Groq's terms say

| Question | Answer | Source |
| --- | --- | --- |
| Are prompts and outputs kept? | Not by default: "By default, Groq does not retain customer data for inference requests." Usage metadata is always collected, but it does not contain inputs or outputs. | [Your Data in GroqCloud](https://console.groq.com/docs/your-data) |
| Any exception? | Yes. Inputs and outputs may be logged only to troubleshoot errors that hurt platform reliability, or to investigate suspected abuse. "These logs are retained for up to 30 days, unless legally required to retain longer." | [Your Data in GroqCloud](https://console.groq.com/docs/your-data) |
| Zero Data Retention (ZDR) | Optional setting in the console (Data Controls). When on, Groq does not keep data even for reliability and abuse monitoring. It disables features that need retention (Batch, fine-tuning). Admins can turn it on globally or per feature. | [Your Data in GroqCloud](https://console.groq.com/docs/your-data); [Services Agreement §4.2](https://console.groq.com/docs/legal/services-agreement) |
| Used for training? | No. "Groq is not permitted to use Inputs or Outputs for training or fine-tuning any AI Model Services or other models, unless explicitly granted permission or instructed by Customer." | [Services Agreement §4.2](https://console.groq.com/docs/legal/services-agreement) |
| Where is data stored? | "All customer data is retained in Google Cloud Platform (GCP) buckets located in the United States." Transfers rely on standard contractual clauses. | [Your Data in GroqCloud](https://console.groq.com/docs/your-data) |
| Batch and fine-tuning | Batch files are kept 30 days unless deleted sooner. Fine-tuning weights and datasets are kept until the customer deletes them. We use neither. | [Your Data in GroqCloud](https://console.groq.com/docs/your-data) |

The Services Agreement was last modified on June 22, 2026 (see [Policies & Notices](https://console.groq.com/docs/legal/archive/)
for the current list). The "Your Data" page has no date.

## Outcome

**The terms are acceptable for the MVP. Zero Data Retention has been on since 2027-01-01.**

- No training on our data, and no retention by default. This matches NFR-7.
- **2027-01-01:** Global ZDR was turned on in the Groq console (Settings, Data Controls) by the project owner (#192). The
  console then showed it as enabled, overriding the per-API settings, so inputs and outputs are no longer logged for
  abuse or reliability checks. Data sent before that date may have been kept up to 30 days.
- One thing remains: requests are processed by Groq in the US.
- We use neither Batch nor fine-tuning, which ZDR disables. Keep ZDR on, and check it again if the API key moves to
  another Groq organization. The e2e tests use a generated PDF only.

## Not verified

- The [Data Processing Addendum](https://console.groq.com/docs/legal/customer-data-processing-addendum) and the
  [Privacy Policy](https://groq.com/privacy-policy) were not read in full. The addendum governs personal data and may
  matter if the school or country has data-transfer rules.
- Some Services Agreement sections (8.2 Customer Training Data, 8.3 Feedback, 11.5 deletion within 30 days) were read only
  as a summary, not word for word. The "no training" quote above is from §4.2, which was read verbatim.
- The agreement says "Eligible Customers" may enable ZDR but does not define "eligible". The Your Data page says all
  customers may. The setting was available on our account.
- If the school needs data to stay outside the US, Groq as configured does not meet that, and a separate issue is needed.
