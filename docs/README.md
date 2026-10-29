# Documentation

This folder is the team's shared memory. Keep it current — future-you and your
teammates (and your grader) will thank you.

| File | What goes here | Update when… |
|------|----------------|--------------|
| [requirements.md](requirements.md) | SRS of record: FR/NFR, MVP vs v1, closed questions | scope or a requirement changes |
| [architecture.md](architecture.md) | How the system fits together: components, data, API, flows | the structure or API changes |
| [setup.md](setup.md) | Full steps to run the project locally | the setup steps change |
| [decisions/](decisions/) | Architecture Decision Records (ADRs) — one file per real decision | you make a notable choice |
| [CHANGELOG.md](CHANGELOG.md) | Human-readable history of what changed | behavior changes |

Lab 5 source: `Lab5_Design_StudentCompanion (1).docx` at the repo root.
Diagrams in this folder (architecture, class views A/B, UC-2 and UC-5
sequences) are Lab 5 exports. If a PNG disagrees with `architecture.md`,
**the markdown wins** until the figure is redrawn.

## The one rule

> If a change would surprise a teammate who only reads the docs, update the docs
> in the **same** pull request.
