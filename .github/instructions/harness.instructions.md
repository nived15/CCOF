---
applyTo: "harness/**,tests/**,.github/agents/**,.github/skills/**"
description: "Test and harness rules: never weaken tests, golden files, the invariant register, tiers, evals and guard rails."
---

# Test and harness engineering (T1; guard rails and evals T2)

## Purpose

Tests and the harness are how we know CCOF still keeps its invariants. A weakened test hides a production bug, so
these files change only to make checks stronger or to follow a reviewed behaviour change.

## Invariants

No register invariant has its code here; the harness protects all of them. `harness/invariants.json` lists each
invariant with its sources and protecting tests, and `tests/harness-invariants.test.ts` keeps that true.

## Key files

- `harness/invariants.json` (register), `harness/tiers.json` (risk tiers), `harness/classify-change.mjs`,
  `harness/run-checks.mjs`, `harness/run-mutants.mjs` with `harness/mutants.json`.
- `harness/evals/` (eval bank and trusted grader), `harness/hooks/` (Copilot hook policy),
  `harness/isolation/preflight.mjs`, `harness/context/` (context index and retrieval), `harness/agents/` (agent roles,
  routing, packets, single writer; `harness/agents/roles.json` is the role registry).
- `.github/agents/` (custom agent profiles) and `.github/skills/` (skills): each profile must equal its role in
  `harness/agents/roles.json`; check with `node harness/agents/orchestrate.mjs check`.
- `tests/helpers/`, `tests/scenarios/`, `tests/golden/`, `tests/fixtures/`.

## Decisions

- ADR-0056 regression harness; ADR-0057 agentic programme; ADR-0058 isolation; ADR-0059 hooks; ADR-0060 trusted
  evals; ADR-0061 context and project memory; ADR-0062 custom agents and orchestration (proposed until merged).

## Past mistakes

- **EVAL-NULL-PASS:** the grader counted a missing check as passed. A missing result is a failure.
- **EVAL-EARLY-EXIT:** `process.exit(0)` in candidate code made a hidden test pass. Read the TAP summary, not only
  the exit code.
- P7 mutants survived because boundaries had no exact-value test; add one for each new guard.
- A wall-clock assertion was flaky under load; time a step with its own clock.
- K-5 (Store `python3`) and K-8 (path with spaces) are environment failures, not code failures.
- Agent tool lists: runtimes ignore unknown tool names silently, and no list means every tool. Never widen a read-only
  role; a profile instruction is not a permission boundary (`docs/harness/ORCHESTRATION.md` section 8).

## Checks

```powershell
node --test tests/harness-*.test.ts
node harness/classify-change.mjs --base main
node harness/run-checks.mjs --base main --dry-run
node harness/context/get-context.mjs --validate
node harness/agents/orchestrate.mjs check
```

## Do not

- Never delete, skip, loosen or re-baseline a test or golden file (rule 4). Golden updates need
  `CCOF_UPDATE_GOLDEN=1` only with a stated reason and the `golden-change` label.
- Never change `harness/invariants.json`, `harness/tiers.json`, `harness/mutants.json`, hooks, isolation or eval files
  without the owner's approval; the hook policy protects them.
- Never read eval answers or edit tasks, hidden tests or results to change a score (`docs/harness/EVALS.md`).
- Never set `CCOF_LIVE_TESTS=1` or `CCOF_LIVE_SMOKE=1`; keep test files under 800 lines.