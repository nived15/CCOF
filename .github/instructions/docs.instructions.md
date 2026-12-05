---
applyTo: "docs/**"
description: "Documentation rules: commands must exist in their scripts, plain language, ADR numbering, no customer data."
---

# Documentation (T0)

## Purpose

Operators follow these pages at the customer. A wrong command in a guide is a production incident.

## Invariants

- **DOC-01:** every command and parameter a page shows exists in the script it names. Before you write one, open
  the script and check its `param(...)` block. If the page quotes printed output, check it against the line that
  prints it.

## Key files

- `docs/INDEX.md` (the map, and the pages that read like specs), `docs/STATUS.md`, `docs/CHANGELOG.md`,
  `docs/ROADMAP.md`, `docs/UNKNOWNS.md`, `docs/adr/`.
- **Harness pages** live in `docs/harness/`. The build plan is `docs/harness/BUILD-PLAN.md`; guidance is described
  in `docs/harness/GUIDANCE.md`; project memory in `docs/harness/CONTEXT.md`.

## Decisions

- ADR-0055: deployment-day evidence and client support claims.
- ADR-0061 (proposed until merged): how context and project memory are kept; ADR numbering and the shared 0048.

## Past mistakes

- **Pages that read like specs:** `docs/INDEX.md` lists them. A test may quote them, so a rewording can fail a test
  in `tests/`. Fix the wording, not the test (rule 4).
- **Known drift:** `docs/GATEWAY.md` names `infra/gateway/config/sample-pilot.json`, which is not in the
  repository. It is recorded in `docs/STATUS.md` and still to fix.
- **Duplicate ADR number (K-3):** two ADRs share 0048. Never reuse a number; cite a shared number with its file name.

## Checks

```powershell
node --test tests/docs-long-term-audit.test.ts tests/docs-pseudonymise.test.ts tests/docs-reader-pages.test.ts
pwsh -NoProfile -File tests/Test-PortalGuide.ps1
pwsh -NoProfile -File tests/Test-PublicManualGuide.ps1
node harness/classify-change.mjs --base main            # a docs-only change is T0
```

## Do not

- **Every change** updates `docs/CHANGELOG.md` and `docs/STATUS.md`.
- **A decision** that changes behaviour, a contract or an invariant gets an ADR in `docs/adr/`. Use the next free
  number after the highest file there.
- **Plain language** on reader pages. The tests refuse unknown-register IDs and `CODE-NOTE` placeholders.
- **Prices** carry a source and a retrieval date.
- **No customer data:** no tenant, subscription or object IDs, names or host names. Use the pseudonymized fixtures'
  values or placeholders (rule 3).