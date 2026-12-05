# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decision: [ADR-0057](../adr/0057-agentic-engineering-programme.md).

## Current phase

**Programme setup**, `IMPLEMENTED`, waiting for owner review. No phase A1–A9 has started.

| Item | Value |
| --- | --- |
| Baseline commit | `1cfb2dbfb764fef821a90f3c6c8648ebf343df6e` (`main`, "Update Copilot instructions for clarity") |
| Branch | `harness/agentic-setup` (local only; not pushed) |
| Date | 2026-12-05 |
| Tier | T1 (`node harness/classify-change.mjs --base main`); invariants touched: none |

## Current implementation state

- Harness P0–P10, L0 and the read-only part of L1 are merged (`docs/STATUS.md`).
- At the baseline commit, after `npm ci`: all 14 `tests/harness-*.test.ts` suites pass (131 tests). Eval bank: 41
  tasks (21 replay, 9 seeded, 8 trap, 3 docs-drift).
- Nothing from A1–A9 exists yet: no command guard, hooks, custom agents, trajectory rules, scores or ablation.
- The 16 findings (F-1 to F-16) are in the plan.

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| Order A1 → A9, one phase at a time | Isolation must exist before any agent run is scored; hooks reuse A1's policy; A6 needs A2's trace; A7 needs A3 and A6; A8 needs A7. |
| Reuse the ADR-0056 harness; Node built-ins only | It is tested and running; a new framework adds dependencies and risk. |
| Hooks are a guard rail, not a boundary | This CLI build lets a timed-out `preToolUse` hook's call run, and repository hooks need folder trust (F-13). The no-sign-in environment (A1) is the stronger control. |
| Deterministic gates only | Model-graded scores vary between runs; they may advise, never gate. |
| Changes to `tiers.json`, the guidance test's pinned lists and workflows are owner-approved steps inside A2, A4, A5 and A9 | Repository rule 8 and the eval `PROTECTED` list. |
| ADR number 0057 | Highest file is 0056; 0048 is duplicated (K-3), so 0057 is the next unique number. |
| Installed locked dependencies (`npm ci --ignore-scripts --no-audit --no-fund`, root only) | Three harness suites failed with `ERR_MODULE_NOT_FOUND` before it (F-1). No manifest or lockfile changed. |

## Files changed

- New: `docs/harness/AGENTIC-PLAN.md`, `docs/harness/AGENTIC-STATUS.md`, `docs/harness/AGENTIC-HANDOFF.md`,
  `docs/adr/0057-agentic-engineering-programme.md`.
- Edited (additive): `.github/copilot-instructions.md` (a short programme section outside the invariants section),
  `docs/STATUS.md`, `docs/ROADMAP.md`, `docs/CHANGELOG.md`.

## Tests executed and actual results (2026-12-05, Node v26.13.0, Windows, live flags `0`)

| Command | Result |
| --- | --- |
| `node --test --test-reporter=tap tests/harness-*.test.ts` at baseline, before `npm ci` | 52 pass, 3 fail (`harness-fixture-clean`, `harness-scenarios`, `harness-version-skew`: `decimal.js` not installed) |
| same, after `npm ci` | 131 pass, 0 fail |
| `node harness/run-checks.mjs --base main` (T1: 5 checks) | 5 of 5 pass |
| `node --test tests/docs-long-term-audit.test.ts tests/docs-pseudonymise.test.ts tests/docs-reader-pages.test.ts` | 60 pass, 0 fail |
| `pwsh -NoProfile -File tests/Test-PortalGuide.ps1` | exit 0 (3 PASS lines, 0 FAIL) |
| `pwsh -NoProfile -File tests/Test-PublicManualGuide.ps1` | exit 0 (180 command blocks parsed, none executed) |
| `npx tsc -p tsconfig.typecheck.json` | exit 0 |
| `node --test tests/harness-invariants.test.ts tests/harness-tiers.test.ts` | 16 pass, 0 fail |
| `node --test tests/harness-*.test.ts` (all 14 suites, with this change) | 131 pass, 0 fail |
| `node .ironclad/gate.mjs --stage pre-commit` | PASS: 14 pass, 1 warn (pre-existing `quality.filesize`, 6 files, as in BASELINE), 0 fail |
| `gh api repos/nived15/CCOF/branches/main/protection` (read-only) | 404 "Branch not protected"; rulesets `[]` |
| `gh run list --workflow harness.yml --limit 5` (read-only) | 5 of 5 nightly runs failed, only in **Dependency audit**; **Mutation sentinels** passed |

Not run: the full `npm test`, admin and client suites (not required for T1), the mutants, any eval task, anything live.

## Known limitations

- Programme docs describe controls that **do not exist yet**. Today the hard rules are documented, not enforced for a
  live agent session.
- Hook behaviour is taken from this Copilot CLI build's documentation (1.0.121-2); VS Code and cloud agent support is
  not verified.
- Local machine: Node 26 not 22 (K-6); `python3` Store alias (K-5); `Test-ConfigImport.ps1` hang with VS Code open
  (K-7).

## Owner actions

1. Review this branch; approve it, and say whether Copilot may push it and open a pull request.
2. Branch protection on `main` is **not set** (F-2). Decide whether to require `Public source (Node 22)`,
   `Public source (Node 26)` and `Harness tier checks` now (P8 checkpoint), in **Settings → Branches**.
3. Decide how to treat K-2 so the nightly job is useful again (F-3). Not part of A1.
4. For A1: confirm the deny list scope in the plan, and whether the Copilot CLI sandbox should be on for this work.

## Next phase and exact starting instructions

**Next: A1 — Execution isolation**, only after the owner merges this setup. Start a new session and say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md` and the A1 section of
> `docs/harness/AGENTIC-PLAN.md`. Do phase **A1** only, on a new branch `harness/a1` from `main`. Set A1 to
> `IN_PROGRESS` in `docs/harness/AGENTIC-STATUS.md`. Write `tests/harness-command-policy.test.ts` first and show it
> fails, then build `harness/agent/command-policy.mjs` and `harness/agent/agent-env.mjs`, and use them in
> `harness/evals/run-eval.mjs`. Run every check `node harness/run-checks.mjs --base main --dry-run` lists, plus
> `node --test tests/harness-evals.test.ts`. Stop at the A1 human checkpoint, write the completion report, and update
> this handoff.
