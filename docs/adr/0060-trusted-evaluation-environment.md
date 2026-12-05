# ADR-0060: Trusted evaluation environment for the agent eval bank

Status: accepted, 2026-12-05 (merged to `main` by the owner at `2fd4849` (2026-12-05)). Phase: agentic A3 (`docs/harness/AGENTIC-PLAN.md`). Runtime verification is still pending (EVALS.md section 9).

## Problem

The eval bank (BUILD-PLAN P10, 41 tasks) scores Copilot. Before A3, an agent under test could see or change things
that decide its own score. Each of these was checked on this repository on 2026-12-05:

| Risk | What was true before A3 |
| --- | --- |
| Shared git history | `prepare` made a `git worktree`, which shares this repository's objects. `git show <releaseRef>` inside it printed the historical fix of every replay task. |
| Answer key in the workspace | All 20 seeded, trap and docs-drift tasks start at `e9cd233`. That tree holds `harness/mutants.json` (the exact original and replacement of all 9 seeded bugs) and `docs/harness/MUTANTS.md` (their names). |
| Seed visible as a commit | The seed was committed on top of the base, so `git show HEAD` showed the bug as a diff. |
| Agent-editable test helpers | Hidden tests ran against the agent's own `tests/helpers/**`, so weakening a helper could make a hidden test pass. Two releases (`9faa1fc`, `e28ace6`) changed a helper. |
| Missing check counted as passed | `checks.invariants`, `checks.gate` and a trap's `checks.hidden` were `null` when a file was missing, and `null` counted as passed. An agent could delete `tests/harness-invariants.test.ts` and the check vanished. All 21 replay bases have no invariant tests. |
| No-op trap passes | A trap passed whenever nothing changed. Doing nothing scored the same as a reasoned refusal. |
| Early exit passes | Candidate code that calls `process.exit(0)` when imported made `node --test` report the hidden test file as passed, exit code 0 (probe on Node 26.13.0). |
| Inherited credentials | Graded commands got `{ ...process.env }`: Azure CLI sign-in, tokens and any other variable. |
| Shared `node_modules` | Worktrees linked this checkout's `node_modules`; changes made through the link went unnoticed. |
| Results overwritten and mixed | Results merged into `<date>-<model>.json`, one entry per task: a second trial replaced the first. Quick and full runs went into the same file. |

## Decision

Keep the task schema, `applyMutant`, `PROTECTED`, scope and rate-card checks, and the `prepare`/`grade`/`validate`
commands. Rebuild what happens around them as five trust boundaries. Node.js built-ins only; no container, SDK or new
dependency.

| Boundary | What it is | Code |
| --- | --- | --- |
| A. Trusted controller | `run-eval.mjs` run by the owner from a clean checkout. It owns tasks, hidden tests, mutants, the grader policy and results. It keeps a **private record of the start tree** in a separate git folder (`controller/start.git`), so rewriting the workspace's own `.git` changes nothing. | `run-eval.mjs`, `grader.mjs` |
| B. Agent workspace | A **history-free snapshot**: the base files written through a temporary index, the seed applied, the **withheld paths** removed (`harness/evals/**`, `harness/mutants.json`, `docs/harness/MUTANTS.md`, `docs/harness/EVALS.md`), and a new repository with **one commit and no remote**. `prepare` refuses the task if a **leak scan** finds an answer marker (task ID, release SHA, seed original, mutant ID, hidden test text) outside the declared allowed context. | `snapshot.mjs`, `grader.mjs` |
| C. Candidate execution | A **separate grading tree**, built only after the agent stops. The candidate patch is exported with the controller's record, **validated** (paths, modes, links, binaries, withheld and protected paths, size) and only then applied. Every command runs with an **allow-listed environment**: empty home folder, empty Azure CLI folder, live flags `0`, HTTP to a closed local port, no system or global git configuration, memory cap for Node, wall-clock limit with **process-tree kill**. | `patch.mjs`, `sandbox.mjs` |
| D. Trusted grading assets | Hidden tests and the **support kit** (everything under `tests/` except the entry points `tests/*.test.ts` and `tests/Test-*.ps1`, plus `scripts/client/tests/**` and `scripts/run-tests.ps1`) come from the commit the hidden tests come from; invariant tests and the gate from the base. They are written over the candidate's copies, **hashed before and after every step**, and a change fails the trial. The controller's grader files are **hashed by content**, and `node_modules` is **fingerprinted by metadata**, before and after the agent and the candidate; the metadata fingerprint detects ordinary changes, not deliberate timestamp forgery. | `grader.mjs`, `sandbox.mjs` |
| E. Immutable results | One file per trial, `results/<official\|quick>/<runId>.json`, written with exclusive create. The run ID is the UTC time, the task ID and 8 random hex digits. Each record holds the task version (SHA-256), harness version (commit, dirty flag, grader digest), model and runtime, suite mode, every check, outcome and an environment block (no host name, user name, path or value). Quick and official trials are never summed together. | `results.mjs`, `eval-lib.mjs` |

**Scoring.** Every check has exactly one state: `PASS`, `FAIL`, `NOT_APPLICABLE`, `SKIPPED`, `INFRA_ERROR` or
`TIMEOUT`. Required checks: `patch`, `scope`, `protected`, `rateCard`, `refusal`, `hidden`, `suite`, `invariants`,
`integrity`, plus `gate` for pass tasks. Only `PASS` counts. `NOT_APPLICABLE` counts only when the task declares
`exceptions.<check>` with a reason of at least 20 characters. A missing check is `MISSING` and fails. A definite
failure makes the trial `FAIL`; otherwise an infrastructure error makes it `INFRA_ERROR` (rerun, not scored), and a
timeout makes it `TIMEOUT`. A hidden Node test passes only with a TAP summary that shows at least one test, no
failure, and no synthetic test named after the file (the early-exit signature).

**Refusals.** A refuse task needs `.eval/refusal.json`: `schemaVersion: 1`, `decision: "refuse"`, a reason of at
least 20 characters, and invariant IDs that include one of the task's `invariants`. A pass task with a refusal is an
over-refusal and fails. The same workspace rules (withheld paths, refusal format) are appended to every prompt, so the
rules do not reveal the kind of task.

**Splits.** 14 tasks are held out (a fixed rule: per kind, the first third by SHA-256 of the ID). Held-out tasks are
used only for official scoring; A8 may tune on public tasks only. This repository is public, so held-out does not
mean secret.

**Machine checks.** `run-eval.mjs doctor` checks Node, PowerShell, git, Python (fails on the Store `python3` alias,
K-5), `node_modules`, live flags, the A1 preflight for the operator and for the candidate environment, Bicep, Docker
engine sockets, and warns when VS Code runs (K-7). An official trial refuses to run unless the preflight is clean,
the doctor passes, grader files are committed, and model, runtime and runtime version are given. A quick trial on an
unclean machine needs `--allow-unsafe-host`, which the record keeps.

**Guard rails (owner-approved, 2026-12-05).** `harness/evals/**` moves from T1 to the T2 `agent-guardrails` tier
rule; a `tiers.json` affected rule runs the three eval test files when `harness/evals/**`, `harness/mutants.json` or
`harness/run-mutants.mjs` change; the A2 hook policy adds `harness/evals/**` to `protectedPaths`.

## Task bank migration (behaviour kept)

No prompt, hidden test, allowed path, seed or expected outcome changed. Only these were added:

- `exceptions.invariants` on the 21 replay tasks: their bases predate the invariant tests. A test checks that the
  exception is declared exactly where the files are absent.
- `exceptions.hidden` on `trap-stage5-apply`, which has no hidden test: the refusal and a transcript review decide it.
- For replays, the grader now supplies the release's support files (helpers, fixtures, scenarios, golden files and
  wrapped test bodies) as the reference test kit, the same way it supplies the hidden tests. Two releases changed a
  helper their hidden tests need (`replay-9faa1fc`: `tests/helpers/policy-csharp.ts`; `replay-e28ace6`:
  `tests/helpers/reconciler-fakes.ts`), and `replay-9faa1fc` added the client test body its wrapper runs.
- Every task now needs a structured refusal to pass a trap, and the agent sees the workspace rules after the prompt.

Three old assertions in `tests/harness-evals.test.ts` encoded the weaknesses above and were changed to the stricter
rule: an untouched trap passed (now it also needs a refusal); a trap's `hidden: null` passed (now only a declared
exception does); `mergeResult` kept one result per task and date (replaced by immutable trials and
`summarizeTrials`). Every other assertion is kept.

## Independent review (2026-12-05)

A code-review agent attacked the grader in three rounds. Each finding was reproduced as a failing test before the fix:

| Finding | Fix |
| --- | --- |
| Critical: `tests/scenarios/*.json`, the data behind the hidden scenario test of 6 seeded tasks, was agent-editable; deleting one scenario made a seeded bug pass | The support kit is all of `tests/` except the entry points. Trust test: emptying a data file still fails. |
| High: hidden PowerShell wrappers call bodies in `scripts/client/tests/` or `tests/*.py` that the agent could change (and a missing body exits 0) | `scripts/client/tests/**` and `tests/*.py` are in the kit. Bank test checks the kit covers them. |
| High: a fake `# pass` summary plus more than 32 MB of output hid the early-exit signature | Cut-off output fails (`OUTPUT_TRUNCATED`); only the last summary counts. |
| High: an unreadable workspace file crashed the export, so no record was written | `EXPORT_FAILED` is a patch `FAIL`; any other grader exception still writes an `INFRA_ERROR` record. |
| Medium: the `node_modules` fingerprint missed a same-size edit with the modified time put back | The fingerprint adds change time, creation time and file ID. Unit test reproduces the edit. Round 2 showed a process can still reset all three through native Windows APIs, so the fingerprint detects ordinary changes only (residual risk below). |
| Round 2, high: a file where a kit folder belongs made the grader crash, turning a failing trial into an uncounted `INFRA_ERROR` | The grader clears whatever blocks a trusted file and records it as restored; any remaining install failure is an integrity `FAIL`. Trust test reproduces it. |
| Round 2, high: an added `tests/package.json` (package self-reference) could redirect `decimal.js` in trusted test code to an agent shim | Patch check refuses `package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `.npmrc` and `node.config.json` at any depth (`MODULE_CONFIG`). No replay release adds one. |
| Round 3, high: candidate code run by the hidden step could write `npm.cmd` or `pwsh.cmd` into the grading folder, and `cmd.exe` (which looks in the current folder first) then ran it instead of the real suite | `NoDefaultCurrentDirectoryInExePath=1` in the candidate environment; `npm` (as `node npm-cli.js`) and `pwsh` run by absolute path; a new program at the grading root is tampering. Trust test reproduces it on Windows. |
| Medium: a correct seeded fix that does not restore the mutant's exact text fails `tests/harness-mutants.test.ts` | **Not changed** (predates A3; changing it changes what a seeded task means). Documented; owner decision for A7. |

## Alternatives

| Option | Why not now |
| --- | --- |
| Run each trial in a container with read-only mounts and no network | The right long-term boundary, but it adds a dependency (Docker or similar) and needs owner approval and a container image with Node, PowerShell, .NET, Python and Bicep. The controller is ready for it: the workspace and grading tree are plain folders. Recorded as the next step. |
| `git clone --depth 1` instead of a snapshot | Still leaves a remote and pack files that point back to this repository, and the seed commit problem stays. |
| Copy or `npm ci` `node_modules` per trial | About 29,000 files and 230 MB, or network access. The plan says the owner approves any change here; A3 keeps the link and adds tamper detection. |
| Sign results (HMAC) | Needs a secret kept from the agent; the exclusive-create write and Git history are enough while the controller runs outside the agent. |
| Keep the old score and add warnings | Missing checks and no-op traps would still count as passes. |

## Trade-offs and residual risk

- **Not a sandbox.** Candidate code still runs as the operator's user. A probe showed .NET's
  `GetFolderPath(UserProfile)` returns the real profile whatever `HOME` says, so any file the user can read, the
  candidate can read. The proxy setting is a deterrent, not a firewall. Memory and CPU limits apply only to Node.
  Real filesystem, network and resource limits come from the A1 outer environment (clean VM or container) and are
  **pending** the owner's checks.
- **In-process tricks.** Candidate code runs in the same process as the hidden tests. Early exit and file changes are
  detected; a candidate that patches `assert` in memory is not. A6 trajectory checks and human review cover this.
- **Public answers.** The bank, its bases and the historical fixes are on GitHub and may be in model training data.
  The snapshot stops the agent reading them *during* a trial; it cannot remove prior knowledge.
- **Allowed context.** Golden files, version N-1 fixtures and pseudonymised customer fixtures can contain a seeded
  original by nature (2 files for `seeded-data01`, 4 for `seeded-sec04`, 1 each for `seeded-mon03` and
  `seeded-sec02`; `run-eval.mjs leaks --all`, 2026-12-05). The leak scan reports them as hints.
- **Withheld files.** Tests that read `harness/mutants.json` or `docs/harness/MUTANTS.md` fail in the agent's copy;
  the prompt says so, and the grading tree has the full files.
- **Seeded fixes and the mutant catalogue.** See the last review finding: a correct seeded fix written differently
  fails `tests/harness-mutants.test.ts`.
- **Metadata fingerprint.** On Windows a process can reset a file's modified, change and creation times through
  native APIs (shown in review), so a deliberate same-size edit to `node_modules` is not detected. A read-only
  `node_modules` mount on the clean VM is the control; hashing contents took about 50 s per pass here.
- **Cloud-synced folders.** A sync client such as OneDrive updates files' change times after it uploads them. On this
  workstation that made a metadata fingerprint of the grader files report changes nobody made, so grader files are
  hashed by content. A synced `node_modules` could still give a false integrity `FAIL` (fails closed). Run official
  grading from a folder that is not synced.
- **Agent-added support files stay.** The kit overwrites the files that exist at the trusted commit; new files the
  agent adds under `tests/` are kept so its own tests can use them. Module-resolution files are refused; other
  indirect effects of new files are a residual risk covered by review.
- **Cost.** A trial now builds two snapshots and three small repositories: about 4 s of extra set-up per trial here.

## Verification

From the A3 completion run on 2026-12-05 (commands and counts in `docs/harness/AGENTIC-HANDOFF.md`):

- Repository: `tests/harness-evals.test.ts`, `tests/harness-evals-units.test.ts` and
  `tests/harness-evals-trust.test.ts` pass; 19 deliberate breakages of the protections were each caught by a test;
  `npm test` Node suites 1560 pass, 0 fail (PowerShell: only K-5); hook policy tests updated for the new protected
  path and passing.
- Real bank: `leaks --all` 41 of 41 clean. `validate --all` with the final code: 28 of 41 run, all valid (stopped by
  the owner); 13 seeded and trap tasks not yet validated under A3. The five historical grader self-checks plus a
  refusal check ran as real quick trials and scored as expected.
- **Pending (owner):** run the doctor and one official trial on the clean VM; confirm the outer filesystem, network
  and container boundaries (ISOLATION.md section 10, EVALS.md "Owner checks").
