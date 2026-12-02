# Documentation

This folder is the team's shared memory. Keep it current — future-you and your
teammates (and your grader) will thank you.

| File | What goes here | Update when… |
|------|----------------|--------------|
| [requirements.md](requirements.md) | SRS of record: FR/NFR, MVP vs v1, closed questions | scope or a requirement changes |
| [architecture.md](architecture.md) | How the system is built (MVP), data model, Edge Function interface, flows, differences from Lab 5 | the structure, tables or functions change |
| [process.md](process.md) | How we work (Scrum-inspired), iterations, and how requirements changed and why | the process or a requirement changes |
| [groq-data-retention.md](groq-data-retention.md) | What Groq keeps, for how long, and whether it trains on our data (NFR-7), with source links | the LLM provider or its terms change |
| [setup.md](setup.md) | Full steps to run the project locally | the setup steps change |
| [decisions/](decisions/) | Architecture Decision Records (ADRs) — one file per real decision | you make a notable choice |
| [CHANGELOG.md](CHANGELOG.md) | Human-readable history of what changed | behavior changes |

Lab 5 source: `Lab5.docx` at the repo root. Its five figures are in this folder
(`figure-1-architecture.png` to `figure-4-sequence-lecture-pdf.png`). They show the
post-MVP design (Next.js, Express, worker), not the built MVP. Where a figure
disagrees with `architecture.md`, **the markdown wins** (§8 there lists every
difference and links each figure).

## The one rule

> If a change would surprise a teammate who only reads the docs, update the docs
> in the **same** pull request.
