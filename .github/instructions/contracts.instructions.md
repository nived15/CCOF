---
applyTo: "src/contracts/**,config/model-families.json,config/contract-schedule.json,config/core.answers.example.json,config/core.answers.schema.json,config/ha-recommendations.json,config/stage-roles.json,config/stage-roles.schema.json"
description: "Shared contracts: model families, group registration and configuration files read by several apps."
---

# Shared contracts (T2: contract)

## Purpose

These types and files are read by more than one app (gateway, resolver, sync, reconciler, admin). Old and new
versions run side by side during an upgrade, so a change must stay readable by the version before it. The rate card
has its own area file (money).

## Invariants

- **SEC-04:** model admission is an exact, case-sensitive match; no prefixes, wildcards or date stripping
  (`config/model-families.json`, `src/contracts/model-families.ts`).
- **SEC-05:** `fable` and `mythos` need `CYB` or `restrictedFamiliesApproved: true`
  (`src/contracts/group-registration.ts`).
- **DATA-01:** `decisionVersion: 3` and the cache namespace `ccof-ent:d3` (`config/model-families.json`).
- **DATA-03:** document shapes and IDs that Cosmos stores are contracts.

## Key files

- `src/contracts/model-families.ts`, `src/contracts/group-registration.ts`, `src/contracts/cache-suggestions.ts`,
  `src/contracts/user-tags.ts`.
- `config/model-families.json`, `config/contract-schedule.json`, `config/stage-roles.json` and their schemas.

## Decisions

- ADR-0028: one frozen family contract, no parallel implementations.
- ADR-0034: group-centric onboarding (status still proposed; the code follows it).

## Past mistakes

- A field added without a default breaks the previous version during an upgrade; `tests/harness-version-skew.test.ts`
  replays version N-1 against the new code.
- Problems are reported as field paths with codes, never values (`group-registration.ts`), so no customer value
  reaches a log.

## Checks

```powershell
node --test tests/model-families-contract.test.ts tests/group-registration.test.ts tests/cache-suggestions.test.ts
node --test tests/user-tags.test.ts tests/cost-contract-schedule.test.ts
node --test tests/harness-version-skew.test.ts tests/harness-golden-names.test.ts tests/harness-scenarios.test.ts
node harness/run-mutants.mjs --area contracts       # commit first
```

## Do not

- Never rename or remove a field, a container, a document ID or a family; add, default and keep the old one.
- Never loosen model matching (no lower-casing, prefixes or wildcards).
- Stop and ask before any change to a contract (rule 8 and `.github/prompts/feature.prompt.md`).