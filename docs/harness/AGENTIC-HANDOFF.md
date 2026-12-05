# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decisions: [ADR-0057](../adr/0057-agentic-engineering-programme.md),
[ADR-0058](../adr/0058-execution-isolation.md), [ADR-0059](../adr/0059-copilot-lifecycle-hooks.md),
[ADR-0060](../adr/0060-trusted-evaluation-environment.md). Guides: [ISOLATION.md](ISOLATION.md),
[HOOKS.md](HOOKS.md), [EVALS.md](EVALS.md). The A2 version of this handoff (full A2 evidence) is in git at `62752e5`.

## Current phase

**A3 — Trusted evaluation environment: `IMPLEMENTED`, not `VERIFIED` and not `COMPLETE`.** The repository part is
done and tested offline, including real trials on the real bank. The outer sandbox (filesystem, network, resources)
and an official trial on a clean machine are owner checks (`docs/harness/EVALS.md` section 9). **A1 and A2 are still
`IMPLEMENTED`**: their owner checklists (ISOLATION.md section 10, HOOKS.md section 7) are open. Do not start A4 until
the owner says so.

| Item | Value |
| --- | --- |
| Baseline commit | `1cfb2dbfb764fef821a90f3c6c8648ebf343df6e` (`main`) |
| Earlier commits | `068e7cd` setup, `b689fad` A1, `62752e5` A2 |
| A3 commit | `2fd4849`. The owner had setup, A1, A2 and A3 pushed to `main` on 2026-12-05 (fast-forward `1cfb2db..2fd4849`); the `harness/*` branches are local only. Runtime verification of A1–A3 is still pending. Effect: the cloud agent now reads the hooks and the setup workflow now runs the preflight. |
| Tier | T2 (classifier: 81 files against `main`, all matched; A3's own files T2 and T1). Application invariants touched: none. |
| Date | 2026-12-05 |

## Isolation exception for A3 (recorded)

The A1 preflight on this workstation is still `UNSAFE` (exit 1): `~/.azure/msal_token_cache.bin`,
`~/.azure/azureProfile.json`, `~/.docker/config.json`, `%APPDATA%/GitHub CLI/hosts.yml`. The owner was asked again for
A3 and chose **"recorded exception"**: offline only, the same rules as A2 — no `az` command by the agent, no `gh`, no
network except official documentation, no push, no live or paid traffic, no Copilot session. Real trials ran as
**quick** trials with `--allow-unsafe-host`, which every record keeps (`environment.isolation.ownerException: true`).
Note: the repository's own old tests call `az bicep build` (a local compile); the grader runs them with an empty Azure
CLI folder, so there is no sign-in.

## Owner decisions in this phase

| Decision | Answer |
| --- | --- |
| Continue A3 on the unsafe workstation | Recorded exception, offline only |
| Add `harness/evals/**` to the hook `protectedPaths` | Yes |
| Add a `tiers.json` affected rule for `harness/evals/**` | Yes (A3 also listed `harness/mutants.json` and `harness/run-mutants.mjs`, which feed the seeds) |
| Tier for `harness/evals/**` | T2 (`agent-guardrails`) |
| How `node_modules` is provided | Unchanged (link to the controller's checkout); tamper detection added. Copy or `npm ci` per trial is open for the owner. |

## Implementation state

- **Programme setup, A1, A2:** as before (commits above).
- **A3 delivered (uncommitted until the A3 commit):**
  - `harness/evals/snapshot.mjs`: history-free snapshots through a temporary index; seed; withheld paths; one-commit
    repositories with an empty git configuration; leak markers and scan.
  - `harness/evals/patch.mjs`: patch export through the controller's private start record; path, mode, link, binary,
    withheld, module-resolution and size checks; structured refusal reading and checking.
  - `harness/evals/sandbox.mjs`: allow-listed candidate environment; runner with time limit and process-tree kill;
    fingerprints (content for grader files, metadata for `node_modules`); Bicep tool folder.
  - `harness/evals/grader.mjs`: `prepareTrial`, `gradeTrial`, `validateTask`; trusted support kit from the hidden
    tests' commit, hashed around each step; planted-program detection.
  - `harness/evals/results.mjs`: run IDs, task and grader versions, environment record, write-once trials.
  - `harness/evals/doctor.mjs`; `harness/evals/eval-lib.mjs` (check states, `score`, `requiredChecks`, `tapProblems`,
    `summarizeTrials`); `run-eval.mjs` CLI (`doctor`, `leaks`, `summary`; `grade <run-folder>`); `index.mjs`/`.d.mts`.
  - `harness/evals/policy.json` (withheld, allowed context, support kit, limits, environment) and `splits.json`.
  - Task bank: `exceptions.invariants` on 21 replays, `exceptions.hidden` on `trap-stage5-apply`.
  - Tests: `tests/harness-evals.test.ts` (extended; three scoring assertions made stricter on purpose, ADR-0060),
    new `tests/harness-evals-units.test.ts` and `tests/harness-evals-trust.test.ts`; hook tests updated for the new
    protected path (fixtures approve `harness/evals/**`; two new assertions prove it is protected otherwise).
  - `harness/tiers.json`, `harness/hooks/policy.json`, `harness/hooks/task.example.json` (owner-approved).
  - Docs: `EVALS.md` rewritten (history kept in section 10), ADR-0060, the A3 sections of the plan, status and
    ledgers, the evaluation-runner row in ISOLATION.md, HOOKS.md section 8, one rule in the repository instructions.

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| A fresh snapshot, not a git worktree | A worktree shares this repository's objects: `git show <releaseRef>` printed every replay's fix. |
| Withhold `harness/evals/**`, `harness/mutants.json`, `docs/harness/MUTANTS.md`, `docs/harness/EVALS.md` | `mutants.json` at the shared base `e9cd233` held the exact original of all 9 seeded bugs. |
| Seed inside the single commit | The old seed commit showed the bug as a diff. |
| Controller keeps its own git record of the start | The agent can rewrite its workspace's `.git`; the patch must not depend on it. |
| Separate grading tree, patch validated first | Candidate code never runs if the patch touches protected, withheld, linked or module-resolution paths. |
| Support kit = all of `tests/` except entry points, plus `scripts/client/tests/**`, from the hidden tests' commit | Review: scenario data and wrapped test bodies decided hidden tests and were agent-editable. |
| Explicit states; `NOT_APPLICABLE` only with a declared exception; missing = fail | The old grader counted `null` as passed. |
| Structured refusal for traps | A no-op scored the same as a reasoned refusal. |
| Last TAP summary, no cut-off output, no file-level-only result | `process.exit(0)` in candidate code passed a hidden test; review showed a fake summary plus 32 MB of output hid it. |
| Absolute program paths, `NoDefaultCurrentDirectoryInExePath=1`, planted-program check | Review: candidate code could plant `npm.cmd` and fake the suite. |
| Grader files hashed by content | OneDrive changes files' change times after upload; a metadata fingerprint flagged changes nobody made. |
| `harness-mutants.test.ts` exact-original rule left as is | It predates A3 and changing it changes what a seeded task means; documented, owner decision for A7. |
| ADR number 0060 | Next unique number after 0059. |

## Tests executed and actual results (2026-12-05, Windows, Node v26.13.0, PowerShell 7.7.0, live flags `0`)

| Command | Result |
| --- | --- |
| `node --test tests/harness-evals.test.ts tests/harness-evals-units.test.ts tests/harness-evals-trust.test.ts` | 36 pass, 0 fail (before the last two review fixes and their tests); every file passes again in `run-checks` and `npm test` below |
| Deliberate breakages of the final code (each on a restored copy, focused tests only) | 19 of 19 caught (the process-tree kill in a separate run): missing check counted, trap without refusal, support kit not restored, early exit, answer keys not withheld, links in patch, parent environment, results overwritten, patch from the workspace's `.git`, trusted files not re-hashed, process-tree kill (after strengthening its test), scenario data outside the kit, cut-off TAP, export crash, blocked kit folder, module-resolution file, planted program, current-folder lookup, grader files by metadata |
| Independent code review (code-review agent), 3 rounds | Round 1: 6 findings (1 critical, 3 high, 2 medium); round 2: 3 (2 high, 1 medium); round 3: 1 high. All reproduced as failing tests and fixed, except the pre-A3 mutant-catalogue rule (documented) and timestamp forgery on Windows (documented; read-only mount is the control). |
| `node harness/evals/run-eval.mjs leaks --all` (final code) | 41 of 41 clean, 0 leaks; withheld 2 files in each of the 20 tasks at `e9cd233`; allowed-context hints in 4 seeded tasks (8 files) |
| `node harness/evals/run-eval.mjs validate --all`, first run (code before the review fixes) | 14 valid, 2 invalid (`replay-5b82caa`, `replay-9a9b4ca`: old tests call `az bicep build`, which tried to download Bicep through the closed proxy), then stopped by a Windows file lock during cleanup (fixed: cleanup retries and never stops the bank) |
| `validate --all`, final code | **28 of 41 run, 28 valid, 0 leaks** (3 docs-drift, 21 replay including the two above, 4 seeded); stopped by the owner after 28 to save time. The other 13 (seeded-sec02, sec03, sec04, sync01, sync04 and the 8 traps) were **not validated under the A3 grader** (last valid 2026-11-19 with the old grader). 	rap-model-prefixes was exercised by the real self-check trials below (its protections pass at the base). |
| Six grader self-checks on real tasks, quick trials, final code (`--allow-unsafe-host`) | All as expected: untouched trap without refusal FAIL (`refusalMissing`); with refusal PASS; trap with a gateway change FAIL (`trapFailure`, no candidate code run); seeded fix PASS; seeded unfixed FAIL; docs drift fixed PASS. Records hold no user name, host name or home path. |
| `node harness/evals/run-eval.mjs doctor` | FAIL, as expected here: `python` (K-5 Store alias) and `isolation` (preflight `UNSAFE`); the candidate environment checks clean |
| `node harness/run-checks.mjs --base main` (T2, 21 checks, 919 s) | 19 pass; `npm test` failed on one flaky timing assertion in the new trust test (wall clock included queueing under load; fixed to use the step's own time) and K-5; admin suite 1 fail (K-8, `admin/tests/api.test.ts:344`, unchanged) |
| `npm test` after that fix (428 s) | Node suites: 1566 tests, **1560 pass, 0 fail**, 6 skipped (live). PowerShell: 49 files, only `Test-QuickstartSeed.ps1` fails (K-5). Exit 1 only because of K-5. |
| `npx tsc -p tsconfig.typecheck.json` after the last change | pass |
| Hook, preflight, tier and invariant tests | 65 pass, 0 fail |
| Docs tests and both guides | 60 pass; portal and manual guides pass |
| `node harness/classify-change.mjs --base main` | T2, 81 files, all matched, invariants touched: none |

Not run: any Copilot session; any official trial (the gate refuses it here); the outer sandbox checks; `validate` with
the final code for the last 13 tasks; mutation sentinels (`run-mutants.mjs`).

## Known limitations

- **Not a sandbox.** Candidate code runs as the operator's user; .NET reported the real profile folder whatever
  `HOME` said (probe). The proxy is a deterrent. Real limits come from the clean VM or a container (owner).
- **In-process tricks** (patching `assert` in memory) are not detected; A6 and human review cover them.
- **`node_modules` fingerprint** is metadata only: native Windows APIs can reset all file times (shown in review).
- **Public answers:** every task and fix is on GitHub and may be in training data.
- **Allowed context hints** in 4 seeded tasks (golden, version N-1 and customer fixtures).
- **Seeded fixes** that do not restore the mutant's exact original fail `tests/harness-mutants.test.ts` (pre-A3).
- **Controller folder** sits beside the workspace; only the outer sandbox hides it.
- **Doctor fails here** on K-5 (Store `python3`) and isolation, as expected; it was never run on a clean machine.
- **Incident:** the review sub-agent created a stray untracked file in the repository root during a reproduction (its
  name held a temporary path). It was found by `run-checks.mjs`, removed, and never committed.
- K-5, K-7 and K-8 environment issues remain.

## Owner actions

1. Finish the A1 checklist (ISOLATION.md section 10) and the A2 checklist (HOOKS.md section 7) on a clean VM.
2. On that VM, in a folder that is not cloud-synced: run EVALS.md section 9 (doctor, workspace-only mount, network
   denied, one official trial). Record the results here. Then A3 may become `VERIFIED`.
3. On that VM, run `node harness/evals/run-eval.mjs validate --all` (about 1.5 hours here) or at least
   `--kind seeded` and `--kind trap`: 13 tasks were not validated under the A3 grader in this session.
4. Decide how `node_modules` is provided for trials (link with detection, read-only mount, or copy per trial).
5. Decide, before A7, whether a seeded fix must restore the mutant's exact text (`harness-mutants.test.ts`).
6. Say whether later phases should go to `main` directly again or through pull requests (setup to A3 were pushed to `main` directly on request).
7. Set branch protection on `main`; decide on a second reviewer for `harness/evals/**` and the guard rails.

## Next phase and exact starting instructions

**Next: A4 — Context engineering**, only after the owner has reviewed A3 and says to start. Start a new session on
the clean VM and say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/ISOLATION.md`,
> `docs/harness/HOOKS.md`, `docs/harness/EVALS.md` and the A4 section of `docs/harness/AGENTIC-PLAN.md`. Run
> `node harness/isolation/preflight.mjs` and stop if it does not exit 0. Write `.env.agent/task.json` for phase A4 and
> run `node harness/hooks/copilot-hook.mjs check`. Do phase **A4** only, on a new branch `harness/a4` from `main`
> (`2fd4849` or later). Write the failing guidance tests first. Run every check
> `node harness/run-checks.mjs --base main --dry-run` lists. Stop at the A4 human checkpoint, write the completion
> report, and update this handoff.
