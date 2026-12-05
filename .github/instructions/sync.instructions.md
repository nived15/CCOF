---
applyTo: "src/sync/**"
description: "Sync rules: Graph membership to Cosmos entitlements, frozen projects, removal limits, account state."
---

# Graph membership synchronisation (T3: deployed behaviour)

## Purpose

The sync reads Entra group membership from Microsoft Graph and writes each person's entitlement document. A wrong
removal cuts people off; a wrong addition gives access. When in doubt, change nothing.

## Invariants

- **SYNC-01:** a failed group read freezes that project; it is never an empty group (`src/sync/plan.ts`).
- **SYNC-02:** removals are withheld when they exceed both removal limits (`plan.ts`, `removal-limits.ts`).
- **SYNC-03:** a person in two classification groups keeps the incumbent, or gets neither.
- **SYNC-04:** disabled accounts are not admitted; an unknown account state is not "disabled" (`plan.ts`, `graph.ts`).
- **SEC-06:** sync reads IDs and account state only; telemetry carries IDs, codes and counts (`telemetry.ts`).
- **SEC-07:** group object IDs authorize; display names are informational only.
- **DATA-03:** Cosmos names, partition keys and document IDs (`src/sync/config.ts`) are contracts.
- **OPS-01 / OPS-02:** `syncEntitlement`, `registrySeed`, `snapshotApply` keep their names; timers register only
  when `CCOF_APP_ROLE` matches (`function-app.ts`).

## Key files

- `src/sync/plan.ts` (pure plan and safety rules), `src/sync/graph.ts` (Graph reads), `src/sync/removal-limits.ts`,
  `src/sync/run.ts`, `src/sync/function-app.ts`, `src/sync/registry-seed.ts`, `src/sync/snapshot-function.ts`.

## Decisions

- ADR-0033: baseline project and classification model, partly superseded by ADR-0034 (proposed).
- ADR-0034: group-centric onboarding (status still proposed; the code follows it).
- ADR-0024: single-administrator quick start (proposed). ADR-0030: snapshot correlation (undecided; gate pending).

## Past mistakes

- **Graph v1.0 `members` does not list service principals** (seen live on 2026-10-12); `src/sync/graph.ts` reads
  them separately. Do not remove that second read.
- Seeded eval tasks show the likely regressions: a 403 read treated as an empty group (SYNC-01), an unknown account
  state treated as disabled (SYNC-04).
- Removal is retirement: group retirement ignores the removal limits on purpose
  (`tests/sync-group-documents.test.ts`).

## Checks

```powershell
node --test tests/sync-*.test.ts
node --test tests/harness-scenarios.test.ts tests/harness-golden-names.test.ts
node harness/run-mutants.mjs --area sync            # commit first
```

## Do not

- Never treat a missing, failed or partial read as "no members" or "disabled".
- Never log names, user principal names or Graph payloads.
- Never call Microsoft Graph or write to a real Cosmos account; Graph writes are forbidden (rule 1).