# Copilot guidance per area (harness P9, extended in agentic A4)

Copilot reads `.github/copilot-instructions.md` on every request. It also reads an area file from
`.github/instructions/` whenever it works on a file that file's `applyTo` matches. For anything else, run
`node harness/context/get-context.mjs --paths <files>` ([CONTEXT.md](CONTEXT.md), ADR-0061).

Every area file has the same headings: Purpose, Invariants, Key files, Decisions, Past mistakes, Checks, Do not.

| File | Applies to | Holds |
| --- | --- | --- |
| `gateway.instructions.md` | `infra/gateway/**` | SEC-04/05/06, DATA-01/02, DEP-06; the duplicated validation and family rules; golden and revision rules; P7, GW-2, DG-3, DEV-3 |
| `resolver.instructions.md` | `src/resolver/**` | SEC-01 to 07, DATA-01/02/03, OPS-01; fail closed, APIM-only callers; G-PREC |
| `sync.instructions.md` | `src/sync/**` | SYNC-01 to 04, SEC-06/07, DATA-03, OPS-01/02; frozen projects, removal limits, Graph service principals |
| `money.instructions.md` | `src/reconciler/**`, `src/cost/**`, `src/usage/**`, `config/rate-card.json` | MON-01 to 06, DATA-03, OPS-01/02; the two reconcile paths, rounding, REH-3; P7 boundaries, DEV-9 |
| `contracts.instructions.md` | `src/contracts/**` and the other `config/*.json` files | SEC-04/05, DATA-01/03; upgrades run old and new side by side |
| `staged.instructions.md` | `infra/staged/**`, `**/*.bicep` | DEP-01 to 05, SEC-02, DATA-03; the `-DotSourceOnly` trap, stage-input hashes; G-RESUME |
| `admin-api.instructions.md` | `admin/src/**`, `admin/openapi.yaml` | caller checks, rate-card history, Cosmos store; AO-6 |
| `admin-ui.instructions.md` | `admin/ui-v3/**`, `admin/ui/**`, `admin/dev/**`, `admin/Build-Ui.mjs` | group-only console, shared text rules, built output |
| `client.instructions.md` | `client/**`, `scripts/client/**` | CLI-01, SEC-06; setup and restore pairs; DG-1, MAC-8, K-7 |
| `analytics.instructions.md` | `analytics/**` | DATA-02, MON-02; ledger columns, workbook build; GW-6, guid IDs |
| `harness.instructions.md` | `harness/**`, `tests/**`, `.github/agents/**`, `.github/skills/**` | never weaken tests; register, tiers, guard rails, evals, agent profiles; EVAL-NULL-PASS, EVAL-EARLY-EXIT |
| `docs.instructions.md` | `docs/**` | DOC-01; docs tests, ADR numbering and the shared 0048, plain language, no customer data |

Prompts in `.github/prompts/`, run from VS Code Copilot Chat (Local harness) with `/bugfix`, `/feature`,
`/docs-change` or `/review`. Their front matter uses `agent:`. Copilot CLI does not read prompt files.

- **`bugfix`:** classify, write a failing test, fix, run `harness/run-checks.mjs`, then record the change.
- **`feature`:** classify, stop at a contract or dependency change, define the feature in tests and add mutants
  for new T3 guards.
- **`docs-change`:** check every command against its script (DOC-01), then run the docs tests.
- **`review`** (`agent: ask`, read-only): review a diff only against the invariants, the tiers and the hard rules,
  and end with a verdict.

`tests/harness-guidance.test.ts` keeps all of these true:

- each area file applies to exactly the paths above, has the seven headings and supported front matter;
- no file has two area files, and every file under the code roots has one;
- each area file names every invariant whose code lives there, and every invariant is named somewhere;
- every invariant ID, path, test glob and ADR the guidance mentions exists; a shared ADR number names its file, and a
  decision that is not accepted says so;
- each area's past mistakes name its records in `harness/context/bugs.json`;
- no line names a forbidden action (`-Apply`, live flags, push) without limiting it;
- the global instructions stay within their size budget and keep hard rules 1 to 9;
- the prompts keep their agents.

When you move a file, add an invariant or record a bug, that test tells you which guidance to update.
