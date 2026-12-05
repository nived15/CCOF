# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decisions: [ADR-0057](../adr/0057-agentic-engineering-programme.md),
[ADR-0058](../adr/0058-execution-isolation.md), [ADR-0059](../adr/0059-copilot-lifecycle-hooks.md),
[ADR-0060](../adr/0060-trusted-evaluation-environment.md),
[ADR-0061](../adr/0061-context-engineering-and-project-memory.md). Guides: [ISOLATION.md](ISOLATION.md),
[HOOKS.md](HOOKS.md), [EVALS.md](EVALS.md), [CONTEXT.md](CONTEXT.md). Earlier versions of this handoff, with their full
evidence, are in git: A2 at `62752e5`, A3 at `c8d2064`.

## Current phase

**A4 — Context engineering and project memory: `IMPLEMENTED`, not `VERIFIED` and not `COMPLETE`.** The repository
part is done and tested offline. Whether each Copilot runtime loads the new area files is an owner check
(`docs/harness/CONTEXT.md` section 9). **A1, A2 and A3 are still `IMPLEMENTED`**: their owner checklists are open. The
owner asked for A4 before A1–A3 were complete (programme rule 1 exception, given in the A4 request). Do not start A5
until the owner says so.

| Item | Value |
| --- | --- |
| Baseline commit | `c8d20647df1293fd2e7c34fb5a3d7dc1915f3084` (`main`, equal to `origin/main` at the start) |
| Branch | `harness/a4`, now merged to `main` |
| A4 commit | `40d28fd`, merged to `main` by the owner on 2026-12-05 (fast-forward `c8d2064..40d28fd`, pushed) |
| Tier | T2 (classifier: 40+ files, all matched one rule; the `harness/evals` trailer change makes it T2). Application invariants touched: none |
| Date | 2026-12-05 |

## Isolation exception for A4 (recorded)

The A1 preflight is still `UNSAFE` (exit 1): `~/.azure/msal_token_cache.bin`, `~/.azure/azureProfile.json`,
`~/.docker/config.json`, `%APPDATA%/GitHub CLI/hosts.yml`. The owner chose **"recorded exception"** again: offline
only; no `az`, no `gh`, no network except official documentation, no push, no Copilot session. `node
harness/hooks/copilot-hook.mjs check` reported `ISOLATION_UNSAFE` as expected. No task file existed and shell calls
ran freely, so the repository hooks were **not active** in this Copilot CLI session; the owner-approved
`.env.agent/task.json` was written for the record.

## Owner decisions in this phase

| Decision | Answer |
| --- | --- |
| Continue on the unsafe workstation | Recorded exception, offline only |
| Protected edits | Approved: `.github/copilot-instructions.md`, `.github/instructions/**`, `tests/harness-guidance.test.ts` extension, prompts `mode:` → `agent:`, one `tiers.json` affected rule, writing `.env.agent/task.json` |
| Duplicate ADR-0048 | Keep both files and names; add a one-line number note to each; declare the pair; forbid new duplicates |
| Replay prompt trailers (F-10) | Include in A4 (made A4 T2; `harness/evals/grader.mjs` and `eval-lib.mjs` approved) |
| Where checkpoints live | Local: `.env.agent/checkpoints/` (gitignored); a committed example only |

## Implementation state

- **Areas:** 12 files in `.github/instructions/`, each with Purpose, Invariants, Key files, Decisions, Past mistakes,
  Checks, Do not. New: resolver, sync, contracts, admin-api, admin-ui, client, analytics, harness. Restructured with
  no rule removed: gateway, money (now also `src/usage/**`), staged, docs. No overlap; full coverage of the code roots.
- **Global instructions:** 10,035 characters (LF), below the pre-A4 size; new "Find the right context" section with
  the trust order; rule 7 typo fixed; every hard rule and invariant kept (key phrases of rules 1–9 are now pinned).
- **Prompts:** `agent:` instead of `mode:` (VS Code prompt-file reference). Copilot CLI does not read prompt files.
- **`harness/context/`:** `index.json` (12 components, ADR relations, the 0048 pair, 20 unpublished ADR numbers,
  13 risks), `bugs.json` (18 agent-proposed records), `adr.mjs`, `checkpoint.mjs`, `retrieve.mjs`, `validate.mjs`,
  `get-context.mjs`, `index.mjs`/`index.d.mts`, `checkpoint.example.json`.
- **Evals:** `stripTrailers` in `eval-lib.mjs`, used by `agentPrompt` in `grader.mjs`; task files unchanged.
- **Tests:** `tests/harness-guidance.test.ts` (11 tests), `tests/harness-context.test.ts` (15 tests, new), one new
  test in `tests/harness-evals-units.test.ts`.
- **Docs:** `docs/harness/CONTEXT.md` (new), ADR-0061 (accepted at the merge), `GUIDANCE.md`, number notes in both
  0048 ADRs, the A4 "As built" in the plan, EVALS.md (trailers), status, STATUS, CHANGELOG, ROADMAP.
- **Working memory for this task:** `.env.agent/checkpoints/a4-context.json` (local); the committed copy is
  `harness/context/checkpoint.example.json`.

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| Paths, checks, invariants, tiers and ADR status are read from their own files; the index holds only links | One source of truth each; no drift |
| Deterministic path and ID matching, no vector index | No measured need; reproducible; no dependency |
| An area matched by a path loads fully; one that only owns a requested invariant adds its file only | The first version loaded 17 invariants and 16 ADRs for a gateway-plus-SEC-02 task |
| Global budget = no growth past the pre-A4 size | Going lower would mean rewording invariants or hard rules |
| ADR-0048 pair kept and declared | File links, code comments, `tests/golden/policy/` and customer fixtures cite them |
| 20 cited-but-missing ADR numbers declared as unpublished | They are cited in many files; any new missing number now fails |
| Bug records start `agent-proposed` | Only the owner may mark memory as reviewed |
| Release commits cited, source commits labelled | Bug-bash source commits (`f5cee9e`, `902a94a`, …) are not in this repository |
| ADR-0061 status "proposed" | Same as ADR-0057–0060 before their merge; area files say so where they cite it |

## Tests executed and actual results (2026-12-05, Windows, Node v26.13.0, PowerShell 7.7.0, live flags `0`)

| Command | Result |
| --- | --- |
| `node --test tests/harness-evals-units.test.ts` (trailer test, before the fix) | FAIL, for the reported reason (trailers kept) |
| `node --test tests/harness-evals-units.test.ts tests/harness-evals.test.ts` (after) | 22 pass, 0 fail |
| `node --test tests/harness-guidance.test.ts` (before the area files, prompts and budget) | 4 of 11 failed, for the expected reasons |
| Deliberate breakages (each on a backup, then restored) | 8 of 8 caught: owner-only areas loaded fully, checkpoint unknown keys allowed, agent decision on an invariant allowed, area forgets its bug, supersession not followed, duplicate-ADR check off, trailers kept, hard rule 3 weakened |
| Independent code review (code-review agent), 3 rounds | Round 1: 4 findings; round 2: 2; round 3: 3. All reproduced as failing tests, then fixed (ADR-0061 "Independent review"). Remaining limit documented: checks find invariant IDs, not paraphrases |
| `node --test tests/harness-guidance.test.ts tests/harness-context.test.ts` (final) | 26 pass, 0 fail (part of the 189 below) |
| `npx tsc -p tsconfig.typecheck.json` (final) | pass |
| `node harness/context/get-context.mjs --validate` (final) | "Context index: valid" |
| `node harness/run-checks.mjs --base main` (T2, on the commit before the review fixes) | 13 of 15 pass. `npm test`: Node 1588 tests, 1582 pass, **0 fail**, 6 skipped (live); PowerShell 49 files, only `Test-QuickstartSeed.ps1` fails (K-5). Admin 219 of 220 (K-8, path with spaces). Client, golden, version skew, docs, typecheck, harness, affected tests pass |
| K-7 during that run | `Test-ConfigImport.ps1` hung on its child `Code.exe --list-extensions` (VS Code open). The agent stopped only those child processes by PID (two, logged); the test then passed |
| Final checks after the review fixes: `node --test` on the harness-invariants, tiers, guidance, context, 3 evals, 3 hooks, isolation-preflight and 3 docs suites | 189 pass, 0 fail |
| `npx tsc -p tsconfig.typecheck.json`; `Test-PortalGuide.ps1`; `Test-PublicManualGuide.ps1`; `get-context.mjs --validate` (final) | all pass; "Context index: valid" |
| `node .ironclad/gate.mjs --stage pre-commit` (final) | PASS: 14 passed, 1 warned (`quality.filesize`, the same six pre-existing files as the baseline), 0 failed |
| `node harness/classify-change.mjs --base main` | T2, every file matched one rule, invariants touched: none |

Four retrieval demonstrations (budget enforcement, gateway authorisation, staged deployment, admin UI) are in
CONTEXT.md section 3 and asserted in `tests/harness-context.test.ts`.

Not run: any Copilot session (so no runtime was seen loading the area files); `copilot instruction list`; mutation
sentinels; the full T2 run after the review fixes (they touched only `harness/context/checkpoint.mjs`, two test
files, the resolver area file and docs, all covered by the targeted reruns).

## Known limitations

- Instructions guide; they do not enforce. Runtime loading of the 12 area files is unverified.
- Retrieval needs paths or invariant IDs; a task given only in words needs its paths named first.
- Checkpoint checks find invariant IDs in common spellings, not intent; credential detection covers known shapes only.
- Area files repeat invariant statements; tests check IDs, not wording.
- Bug records are agent-proposed; source commits of bug-bash fixes are not in this repository.
- ADR-0034 is "proposed" but is a register source for SEC-05, SEC-07 and DATA-01; ADR-0009 says "pending owner
  review"; ADR-0030 is undecided; 20 cited ADR numbers are unpublished.
- Prompt files run only in VS Code's deprecated Local harness (A5: move to skills).
- K-5, K-7 and K-8 remain.

## Owner actions

1. Review the 12 area files against how the customer is operated (plan A4 human checkpoint).
2. Review the 18 bug records in `harness/context/bugs.json`; set `review: "owner-reviewed"` where you agree.
3. Decide ADR-0034's status, and what to do about the 20 unpublished ADR numbers.
4. On the clean VM: CONTEXT.md section 9 (`copilot instruction list`, VS Code references, a cloud-agent task).
5. Decide whether Copilot Memory is on for this repository.
6. Review ADR-0061 and decide whether to merge `harness/a4` (directly to `main` or through a pull request).
7. Still open from earlier phases: the A1, A2 and A3 owner checklists; branch protection on `main`; `node_modules`
   for trials; the seeded exact-original rule before A7.

## Next phase and exact starting instructions

**Next: A5 — Custom agents and orchestration**, only after the owner has reviewed A4 and says to start. Start a new
session on the clean VM and say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/CONTEXT.md` and the A5
> section of `docs/harness/AGENTIC-PLAN.md`. Run `node harness/isolation/preflight.mjs` and stop if it does not exit
> 0. Write `.env.agent/task.json` for phase A5 and run `node harness/hooks/copilot-hook.mjs check`. Run
> `node harness/context/get-context.mjs --paths ".github/agents/**" harness/tiers.json` for the focused context.
> Do phase **A5** only, on a new branch `harness/a5` from `main` (after A4 is merged). Ask before the `tiers.json`
> change for `.github/agents/**`. Write the failing agent tests first. Run every check
> `node harness/run-checks.mjs --base main --dry-run` lists. Stop at the A5 human checkpoint, write the completion
> report, and update this handoff and a checkpoint in `.env.agent/checkpoints/`.
