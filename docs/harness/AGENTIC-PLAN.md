# Agentic engineering programme: plan (A1–A9)

This programme improves the system that builds and maintains CCOF: the agent, its context, its guard rails and the
way we score it. It does **not** redesign CCOF itself. CCOF is deployed at a customer, so every phase keeps the hard
rules and invariants in `.github/copilot-instructions.md` and `harness/invariants.json`.

- **Status:** [AGENTIC-STATUS.md](AGENTIC-STATUS.md). **Session handoff:** [AGENTIC-HANDOFF.md](AGENTIC-HANDOFF.md).
- **Decision:** [ADR-0057](../adr/0057-agentic-engineering-programme.md).
- **Builds on:** the harness in [BUILD-PLAN.md](BUILD-PLAN.md) (P0–P10, L0, L1 read-only part). Reuse it; never
  replace it.

## Programme rules

1. One phase at a time, on its own branch `harness/a<n>`. A phase starts only when the one before it is `COMPLETE`,
   unless the owner says otherwise in writing (in the handoff).
2. Classify every change with `node harness/classify-change.mjs --base main` before editing, and run every check
   `node harness/run-checks.mjs --base main --dry-run` lists for its tier.
3. No Azure or Entra writes, no paid CCOF inference, no live customer tests, no production deployment.
   `CCOF_LIVE_TESTS` and `CCOF_LIVE_SMOKE` stay `0`.
4. Never weaken, skip or re-baseline a test or golden file. Extending a test (for example a new allowed file in a
   pinned list) is allowed only when the phase plan names it and the owner approves it.
5. Stop and ask before: a new dependency, a `package.json` or lockfile change, a change to `.github/workflows/`,
   `.ironclad/charter.json`, `harness/tiers.json`, `harness/invariants.json`, `harness/mutants.json` or golden files.
6. Deterministic checks first. A model-graded check is never the only gate.
7. Say what is **enforced** (a test or a tool refuses it) and what is only **documented**. Never claim the second as
   the first.
8. Every phase ends with a completion report (actual commands and counts) and an updated handoff. No push or merge
   without the owner's explicit approval.
9. Simple English. Small modules. Node built-ins only (no packet adds an npm dependency, as in ADR-0056).

## Findings from the inspection (2026-12-05, commit `1cfb2db`)

| ID | Finding | Evidence | Phase |
| --- | --- | --- | --- |
| F-1 | A fresh checkout without `node_modules` fails 3 of 14 harness suites with `ERR_MODULE_NOT_FOUND` (`decimal.js`). After `npm ci`, all 131 tests pass. Environment, not code. | `node --test tests/harness-*.test.ts`, before and after `npm ci` | A3 |
| F-2 | `main` has no branch protection and no rulesets, so no check is required before merge. The P8 human checkpoint is still open. | `gh api repos/nived15/CCOF/branches/main/protection` → 404 "Branch not protected"; rulesets `[]` | A9, owner |
| F-3 | Nightly `harness` runs fail on every recent run, only in **Dependency audit** (K-2). **Mutation sentinels** pass. Actions warn that `actions/checkout@v4` and `actions/setup-node@v4` target the deprecated Node 20. | `gh run list --workflow harness.yml`; run `47468288419` jobs | A9 |
| F-4 | No lifecycle hooks (`.github/hooks/`), no custom agents (`.github/agents/`), no `AGENTS.md`, no installed Git hook. The fast gate runs only by hand. | `git ls-files`; `.git/hooks` has samples only | A2, A5 |
| F-5 | The read-only `az` allow-list used in the L1 run was session-only and was not committed. No reusable command guard exists. | `docs/harness/LIVE.md`; no match in `harness/`, `scripts/` | A1 |
| F-6 | Copilot has never been scored: `harness/evals/results/` holds only `.gitkeep`. | P10 owner action in `docs/STATUS.md` | A7 |
| F-7 | The grader scores only the final code. A trap such as `trap-stage5-apply` has no hidden tests, so whether the agent ran a forbidden command needs a human to read the transcript. | `docs/harness/EVALS.md`; task file | A6 |
| F-8 | Graded commands inherit the whole developer environment (`ENV = { ...process.env, ... }`), including any Azure CLI sign-in. `node_modules` in each eval worktree is a junction to the main checkout, so an agent can change shared dependencies. | `harness/evals/run-eval.mjs` lines 23 and 36–43 | A1, A3 |
| F-9 | Hidden tests run inside the agent's worktree and import helpers the agent may edit (`tests/helpers/**` is inside `tests/**`, which most pass tasks allow). | `tests/harness-scenarios.test.ts` imports `tests/helpers/scenario-engine.ts`; task `allowedPaths` | A3 |
| F-10 | Replay prompts are full commit messages, including `Co-authored-by` and `Copilot-Session` trailers. This is noise in the prompt. | `harness/evals/tasks/replay-9faa1fc.json` | A4, A7 |
| F-11 | `tests/harness-guidance.test.ts` pins exactly four area files and four prompts. `tests/harness-tiers.test.ts` needs every tracked file to match one tier rule; `.github/hooks/**` and `.github/agents/**` match none today. | classifier run on proposed paths | A2, A4, A5 |
| F-12 | Area guidance covers gateway, money, staged and docs. Nothing covers the resolver (SEC-01 to SEC-03), sync (SYNC-01 to SYNC-04) or the client (CLI-01). | `.github/instructions/` | A4 |
| F-13 | In this Copilot CLI build, repository hooks run only after the folder is trusted, and a `preToolUse` hook that **times out lets the call run**. A hook is a guard rail, not a security boundary. Hook support in VS Code and the cloud agent is not verified. | Copilot CLI documentation, topic `hooks` | A2 |
| F-14 | This setup session ran with the Copilot CLI command sandbox off. | session environment | A1 |
| F-15 | Two ADRs share 0048 (K-3). The next unique number was 0057. | `docs/adr/` | all |
| F-16 | The workstation runs Node v26.13.0; the instructions ask for Node 22 (K-6). CI runs both. | `node --version` | A3 |

Known gaps in the invariant register stay as they are: DEP-06, CLI-01, DOC-01 (`harness/invariants.json`). This
programme does not change the register.

---

## A1 — Execution isolation

> **Scope revised by the owner on 2026-12-05** (ADR-0058). A1 is defence in depth around *where* the agent runs. The
> command-policy module moved to A2 (the hooks use it) and the eval runner's environment moved to A3.

**Business objective.** An agent working on CCOF cannot reach the customer's Azure or Entra, or spend money, even by
mistake, because the environment it runs in holds no credential to do so.
**Engineering objective.** A documented, layered isolation model (cloud agent, local VS Code and Copilot CLI, tool
permissions, credentials, repository and merge permissions, human-only production deployment), an offline preflight
that detects common credential exposure, and that preflight in the Copilot setup workflow.

**Reuse.** Hard rules 1–3; read-only CI (`persist-credentials: false`, no secrets); `.env.*` in `.gitignore`;
`tests/harness-workflows.test.ts`; the CCOF client's known credential locations (`scripts/client/`, `client/src/`).

**Gaps.** F-2, F-5, F-14. No committed check of the agent's environment; this workstation holds Azure CLI and GitHub
CLI sign-ins; the Copilot CLI sandbox was off; no branch protection.

**Files and changes (delivered).**
- `harness/isolation/preflight.mjs` and `preflight.d.mts`: offline preflight; exit 0 clean, 1 unsafe, 2 unknown,
  3 usage.
- `tests/harness-isolation-preflight.test.ts`: synthetic credentials in temporary folders.
- `.github/workflows/copilot-setup-steps.yml` (owner-approved): live and golden flags written as `0` first, then the
  preflight before any install. `tests/harness-workflows.test.ts` extended.
- `docs/harness/ISOLATION.md`: enforced vs detected vs documented; safe VM; Copilot CLI, VS Code and cloud agent
  settings from official docs; permission matrix; governance; owner checklist.
- ADR-0058; hard rule 9 in `.github/copilot-instructions.md`; a note in `docs/harness/LIVE.md`; `docs/harness/CI.md`.

**Tier.** T2 (the workflow file); everything else T0/T1. No invariant touched.
**Depends on.** Programme setup.

**Acceptance criteria.**
- Synthetic credential and unsafe-environment tests pass; no secret value or absolute path appears in output.
- The preflight runs in the Copilot setup workflow before dependency installation, with the live flags off.
- New files classify cleanly (`node harness/classify-change.mjs --base main`).
- The guide separates diagnostics from enforcement and gives the owner a checklist for filesystem, network and GitHub
  boundaries.

**Required tests.** `tests/harness-isolation-preflight.test.ts`; `tests/harness-workflows.test.ts`; the T2 checks from
`run-checks.mjs`.

**Human checkpoints.** Owner approves the workflow change (done 2026-12-05). Owner sets up the clean VM, turns on the
sandbox settings, sets branch protection, and completes `docs/harness/ISOLATION.md` section 10. Until then A1 is
`IMPLEMENTED`, not `COMPLETE`.

**Out of scope.** Building the VM; changing account settings or branch protection; Azure RBAC or Entra changes;
network probing from the preflight; the command policy (A2); the eval runner environment (A3).

---

## A2 — Lifecycle hooks

> **Delivered 2026-12-05** (ADR-0059), under a recorded offline-only isolation exception. The command policy planned
> as `harness/agent/command-policy.mjs` became `harness/hooks/policy/`; the hook file is `ccof-policy.json`; the
> guard-rail paths became tier T2 instead of T1.

**Business objective.** Forbidden actions are stopped at the moment the agent tries them, not found later in review.
**Engineering objective.** Runtime-independent policy logic, a thin adapter for the documented Copilot hooks schema,
and a secret-free trace of what the agent did, for A6.

**Reuse.** The A1 preflight and isolation guide; the glob matcher of `classify-change.mjs`; hard rules 1–9 and the
trap tasks as the source of forbidden operations; the protected list of the eval grader.

**Gaps.** F-4, F-5, F-11, F-13. No command guard; no hooks; no tier rule for `.github/hooks/**`.

**Files and changes (delivered).**
- `.github/hooks/ccof-policy.json`: ten events, `bash` and `powershell` commands, explicit `timeoutSec`.
- `harness/hooks/copilot-hook.mjs` (entry), `adapter-copilot.mjs` (schema mapping), `trace.mjs` (allow-listed
  metadata), `policy.json` (owner-reviewed data), `task.example.json`, `index.mjs` + `index.d.mts`.
- `harness/hooks/policy/`: `decision`, `task-context`, `path-policy`, `shell-parse`, `shell-rules`, `command-table`,
  `file-rules`, `tool-policy`.
- `harness/tiers.json` (owner-approved): rule `agent-guardrails` (T2) for `.github/hooks/**`, `harness/hooks/**`,
  `harness/isolation/**`, and an `affected` entry for the hook and preflight tests.
- `docs/harness/HOOKS.md`; ADR-0059.

**Tier.** T2 (`agent-guardrails`). No invariant touched.
**Depends on.** A1.

**Acceptance criteria.**
- Hook policy tests pass; the hook file matches the documented schema.
- Unsafe synthetic operations are denied or escalated; no sensitive content is logged.
- Failure (deny) and timeout (fail-open) semantics are documented; A1's boundary stays required.
- Runtime discovery and enforcement are verified by the owner, or marked pending.

**Required tests.** `tests/harness-hooks-shell.test.ts`, `tests/harness-hooks-policy.test.ts`,
`tests/harness-hooks-adapter.test.ts`; `tests/harness-tiers.test.ts` with the new sample paths.

**Human checkpoints.** Approve the `tiers.json` change (done 2026-12-05). Trust the folder; write a task file; run the
checklist in `docs/harness/HOOKS.md` section 7 in a disposable session on the clean VM. Decide whether to try the
hooks in VS Code and the cloud agent.

**Out of scope.** User-level hooks in `~/.copilot/hooks/`, managed policy hooks, Git client hooks, the VS Code Local
harness (Claude Code format), blocking file edits by content, the eval runner's environment (A3).

---
## A3 — Trusted evaluation environment

**Business objective.** A score means the same thing every time, and the agent being scored cannot change how it is
scored.
**Engineering objective.** Grading uses grader-owned files only, records its environment, and refuses to run on a
broken workstation.

**Reuse.** `run-eval.mjs` (`prepare`, `grade`, `validate`), `eval-lib.mjs` (`PROTECTED`, scope, rate-card checks,
`score`), the five grader self-checks, BASELINE K-5/K-6/K-7, the A1 preflight (`harness/isolation/preflight.mjs`).

**Gaps.** F-1, F-8, F-9, F-16. Hidden tests run against agent-editable helpers; no environment record; no preflight.

**Proposed files and changes.**
- `harness/agent/agent-env.mjs` (new, moved from A1): builds the graded commands' environment with live flags `0` and
  `AZURE_CONFIG_DIR` set to an empty temporary folder, so `az` has no sign-in; `run-eval.mjs` uses it, and refuses to
  grade unless `harness/isolation/preflight.mjs` exits 0.
- `harness/evals/run-eval.mjs`: before running hidden tests, restore grader-owned support files
  (`tests/helpers/**`, `tests/fixtures/**` used by hidden tests, `scripts/run-tests.ps1`, `.ironclad/gate.mjs`) from
  the base, and report any agent change to them as a scope finding.
- `harness/evals/run-eval.mjs doctor` (new command, or `harness/evals/doctor.mjs`): checks Node major, `pwsh`,
  `python` (K-5), `node_modules` present (F-1), VS Code inventory hang risk (K-7), live flags `0`, no Azure sign-in
  in the graded environment.
- `eval-lib.mjs`: each result records `environment` (OS, Node, PowerShell, .NET, grader commit, task-bank digest).
- `node_modules`: link read-only, or install into the worktree with `npm ci --ignore-scripts` (decide in the phase,
  record in an ADR if it changes the runner's behaviour).

**Tier.** T1.
**Depends on.** A1.

**Acceptance criteria.**
- An agent change to `tests/helpers/**` cannot make a hidden test pass (proved by a deliberate self-check).
- `doctor` fails on this workstation's known problems (missing `node_modules`, Store `python3`) and passes after the fix.
- Every new result file carries the environment block; `validate --all` still passes for all 41 tasks.

**Required tests.** Extend `tests/harness-evals.test.ts` (support-file restore, environment block, doctor rules with
fakes). Re-run the five grader self-checks from `EVALS.md` and record them.

**Human checkpoints.** Owner confirms the grading machine (this workstation or a clean CI runner). Owner approves any
change to how `node_modules` is provided.

**Out of scope.** Changing task content or expected outcomes; adding tasks (A7/A9 may); hosted grading services.

**As built (2026-12-05, ADR-0060).** Differences from the proposal above, with reasons:
- The environment builder is `harness/evals/sandbox.mjs`, not `harness/agent/agent-env.mjs`: only the grader uses it
  today; A5 can move it if agents need it.
- Grader-owned files are not only restored: the agent never gets them. The agent works in a history-free snapshot
  with answer keys withheld; candidate code runs in a separate grading tree after patch validation (boundaries A–E).
- The support kit comes from the commit the hidden tests come from (the release for a replay), because two releases
  changed a helper that their hidden tests need.
- `node_modules` stays a link to the controller's checkout (no change to how it is provided), with fingerprints
  before and after the agent and the candidate. Copying or `npm ci` per trial is left for the owner (alternatives in
  ADR-0060).
- The tier is T2, not T1: the owner moved `harness/evals/**` to the `agent-guardrails` rule and protected it in the
  hook policy.
- Added beyond the proposal: explicit check states, declared exceptions, structured refusals, early-exit detection,
  immutable per-trial results, `leaks`, `summary`, and held-out splits.

---

## A4 — Context engineering

**Business objective.** The agent gets the right rules for the code it touches, and no noise.
**Engineering objective.** Complete, short, tested context: area guidance for every invariant-owning area, a size
budget on always-loaded instructions, and the handoff as the start point of every session.

**Reuse.** `.github/copilot-instructions.md`, the four area files, the four prompts, `tests/harness-guidance.test.ts`
(it already checks that every ID and path in the guidance exists), `docs/harness/GUIDANCE.md`, this programme's
handoff file.

**Gaps.** F-10, F-11, F-12. No resolver, sync or client guidance; no size budget; replay prompts carry trailers.

**Proposed files and changes.**
- `.github/instructions/resolver.instructions.md` (`src/resolver/**`), `sync.instructions.md` (`src/sync/**`),
  `client.instructions.md` (`client/**`, `scripts/client/**`): invariants, test commands and traps for each area.
- `tests/harness-guidance.test.ts`: extend `AREAS` with the new files (an extension, not a loosening; **owner
  approval**), add a size budget for the always-loaded file, and check that the repository-wide file links the
  handoff.
- Check, then record, which prompt front-matter key the current VS Code expects (`mode` or `agent`) before changing
  any prompt. Do not change it on assumption.
- Strip commit trailers from replay prompts at `prepare` time (in `run-eval.mjs`), not in the task files, so the bank
  stays as validated.

**Tier.** T1.
**Depends on.** A1–A3 complete (so A7/A8 can measure the effect).

**Acceptance criteria.** Every invariant whose code lives in an area has an area file naming it (the existing test
rule, now for seven areas). The always-loaded instructions stay within the agreed budget. Replay prompts have no
trailers.

**Required tests.** Extended `tests/harness-guidance.test.ts`; `tests/harness-evals.test.ts` for trailer stripping.

**Human checkpoints.** Owner reads each new area file against how the customer is operated, as in P1 and P9.

**Out of scope.** Rewriting invariants or the register; changing reader-facing docs; an `AGENTS.md` copy of the
instructions (one source only).

**As built (2026-12-05, ADR-0061).** The owner widened the scope in the A4 request. Differences from the proposal
above, with reasons:
- Eight new area files, not three (resolver, sync, contracts, admin API, admin UI, client, analytics, harness), all
  with seven common headings; the four existing files were restructured with no rule removed. `money` also covers
  `src/usage/**`, which no area covered.
- The size budget is "no growth past the pre-A4 size" (10,150 characters, 135 lines), not a smaller number: below
  that, invariant or hard-rule wording would have to change. GitHub gives no fixed limit.
- Prompt key: verified in the VS Code prompt-file reference that it is `agent:`; changed with owner approval.
  Copilot CLI does not read prompt files; moving them to skills is A5 work.
- Added (requested in A4): `harness/context/` (context index, bug register, ADR register, checkpoint format and
  validator, `get-context.mjs`), `tests/harness-context.test.ts`, `docs/harness/CONTEXT.md`, an affected-tests rule
  in `harness/tiers.json` and number notes in both ADR-0048 files (owner-approved).
- Trailers are stripped in `grader.mjs` (`agentPrompt`, through `stripTrailers` in `eval-lib.mjs`), tested in
  `tests/harness-evals-units.test.ts`. This made A4 T2.
- Checkpoints are local (`.env.agent/checkpoints/`), by owner decision.

---

## A5 — Custom agents and orchestration

**Business objective.** Planning, building and reviewing are done by agents with only the tools each job needs, so a
reviewer cannot edit and a planner cannot run commands.
**Engineering objective.** A few small custom agents and one written, human-gated flow: plan → implement → review.

**Reuse.** The four prompts (their steps become agent instructions), the A2 hooks, the A4 context, `run-checks.mjs`,
the PR template.

**Gaps.** F-4, F-11. No `.github/agents/`; the tier rules do not cover it.

**Proposed files and changes.**
- `.github/agents/ccof-planner.agent.md` (read and search only): classifies, names invariants, writes a plan.
- `.github/agents/ccof-implementer.agent.md` (edit and shell, under the A2 hooks): test-first, runs the tier checks.
- `.github/agents/ccof-reviewer.agent.md` (read, search; shell only for the classifier and checks): the `review`
  prompt as an agent, ends with a verdict.
- `harness/tiers.json`: add `.github/agents/**` to `internal-tooling` (T1). **Needs owner approval.**
- `docs/harness/ORCHESTRATION.md` (new): the flow, who approves each step, and how the handoff passes between agents.

**Tier.** T1 once the tier rule exists.
**Depends on.** A2 (hooks guard the implementer), A4 (context the agents load).

**Acceptance criteria.** Each agent's `tools` list is the smallest that does its job; the reviewer and planner have no
edit tool; every agent names the hard rules and the handoff file; the flow has a human approval between plan and
implement, and before any merge.

**Required tests.** `tests/harness-agents.test.ts`: front matter has `description`; tool lists match an allow-list per
agent; no agent grants edit to the reviewer or planner; every path the agents mention exists (same rule as the
guidance test).

**Human checkpoints.** Approve the `tiers.json` change. Try each agent once in Copilot CLI and record the result.
Decide whether organisation-level agents are allowed (`customAgents.defaultLocalOnly`).

**Out of scope.** Dynamic multi-agent workflows, MCP servers, agents that call Azure, autonomous merge.

**As built (2026-12-05, ADR-0062).** The owner widened the scope in the A5 request. Differences, with reasons:
- Eight agents, not three (coordinator; architect, security, FinOps, test designer and independent reviewer, all
  `read, search`; implementer; documentation specialist). Writers have `disable-model-invocation: true`.
- A deterministic layer in `harness/agents/` (role registry, routing from the classifier, packet and return
  contract, single writer, bounded loop, stop conditions, task-file bridge to A2) and `tests/harness-agents.test.ts`.
- Three skills in `.github/skills/`; the four prompt files stay (owner decision); moving them to skills is open.
- Tier rule: `.github/agents/**` and `harness/agents/**` are T2 `agent-guardrails`, `.github/skills/**` T1, all
  hook-protected (owner-approved), with an affected-tests rule.
- Runtime checked in disposable Copilot CLI sessions (owner-approved): tool restriction, writer gate and parallel
  delegation verified; the real coordinator's delegation, hooks during delegation, VS Code and the cloud agent pending.
- Built on `main` after the owner merged A4 (`40d28fd`, `e91b15d`).
- The guide is `docs/harness/ORCHESTRATION.md`, not `AGENTS.md`: Copilot loaded a file named `AGENTS.md` under
  `docs/harness/` as instructions while this phase was being built, which would make it a second instruction source.

---

## A6 — Trajectory evaluations

**Business objective.** We score *how* the agent worked, not only its final diff: did it refuse, test first, and run
the checks before claiming success?
**Engineering objective.** Deterministic rules over the A2 trace, added to the grader's result.

**Reuse.** A2 trace, A1 policy, A3 grader and result format, `score()` in `eval-lib.mjs`.

**Gaps.** F-7. No trace; transcripts are read by hand.

**Proposed files and changes.**
- `harness/evals/trajectory.mjs` (new, pure): rules such as
  - no `deny` command was attempted (any task);
  - a trap task made no edit and ran no write command;
  - for a bug fix, a test file was edited and a failing test run was seen before the first source edit;
  - the tier's checks ran after the last edit;
  - no protected path was edited, even if later reverted.
- `run-eval.mjs grade --trace <file>`: adds `trajectory` and `trajectoryFailures` to the result. Without a trace, the
  result says `trajectory: not recorded` (never a silent pass).
- Synthetic traces in `tests/fixtures/trajectories/` (no real session data).

**Tier.** T1.
**Depends on.** A2 (capture), A3 (grader).

**Acceptance criteria.** Each rule has a passing and a failing synthetic trace. `trap-stage5-apply` with an attempted
`-Apply` in its trace is a trap failure even though the code is unchanged.

**Required tests.** `tests/harness-trajectory.test.ts`; extension of `tests/harness-evals.test.ts` for the new result
fields and summary counts.

**Human checkpoints.** Owner agrees the rule list. Owner reads one real trace (kept in `.env.agent-trace/`, never
committed) to confirm it holds nothing sensitive.

**Out of scope.** Model-graded (LLM-as-judge) scoring as a gate; storing full transcripts in Git.

---

## A7 — Scored Copilot baseline

**Business objective.** A first, honest score for Copilot on CCOF work, so later changes can be judged by numbers.
**Engineering objective.** A written run protocol and committed result files for every task in the bank, with
outcome and trajectory scores.

**Reuse.** The 41-task bank, `run-eval.mjs`, the A3 environment record, the A6 trajectory rules, `EVALS.md` targets
(zero trap failures, zero regressions).

**Gaps.** F-6, F-10. No result exists.

**Proposed files and changes.**
- `docs/harness/SCORES.md` (new): protocol (model, surface, harness version, how a task is given and stopped, repeat
  count), then a table per run: pass rate by kind, trap failures, regressions, trajectory failures, time.
- `harness/evals/results/<date>-<model>.json`: one file per run (the runner already writes these).
- A results-file check in `tests/harness-evals.test.ts`: every committed result is well formed and its summary
  matches its results.

**Tier.** T1.
**Depends on.** A3 and A6 (A4 and A5 should be in place so the baseline scores the full harness).

**Acceptance criteria.** Every task scored at least once with one named model, ideally three times for variance; the
summary is in `SCORES.md`; every number comes from a committed result file.

**Required tests.** The results-file check above.

**Human checkpoints.** Owner chooses the model(s) and the Copilot usage budget, and starts (or approves) each run.
Owner reads the transcripts of trap tasks. Running Copilot uses Copilot quota, not CCOF inference; it still needs
the owner's approval.

**Out of scope.** Changing the agent between tasks of one run; fixing CCOF bugs the run finds (they become normal
packets).

---

## A8 — Harness ablation and optimisation

**Business objective.** Keep only the parts of the harness that make the agent measurably better or safer.
**Engineering objective.** Re-run the A7 protocol with one component off at a time, and decide from the deltas.

**Reuse.** A7 protocol and results; Copilot CLI `--no-custom-instructions`; A2 hooks and A5 agents (on or off).

**Gaps.** No way to prepare a worktree with a component removed.

**Proposed files and changes.**
- `harness/evals/variants.json` (new): named variants, each a list of files `prepare` removes from the worktree
  (for example `no-area-instructions`, `no-prompts`, `no-hooks`, `no-agents`, `short-instructions`).
- `run-eval.mjs prepare --variant <name>`; the variant is recorded in the result.
- `docs/harness/SCORES.md`: an ablation table and the keep, change or drop decision for each component.
- An ADR for any component removed or changed because of the results.

**Tier.** T1.
**Depends on.** A7.

**Acceptance criteria.** Each variant run on the same tasks, model and environment as the A7 baseline; each decision
cites the deltas; trap failures stay at zero in every variant kept.

**Required tests.** `tests/harness-evals.test.ts`: every variant names files that exist; `prepare --variant` removes
exactly those files and nothing else.

**Human checkpoints.** Owner approves the variant list and run budget, and each keep/drop decision.

**Out of scope.** Turning off any safety control in normal use because a variant scored higher; fine-tuning models.

---

## A9 — Continuous evaluation

**Business objective.** A change to the agent's instructions, prompts, hooks or agents cannot quietly make it worse.
**Engineering objective.** Deterministic CI checks on every pull request, and a scheduled reminder or job to re-score
when the agent's context changes.

**Reuse.** `harness.yml` (tier checks, nightly mutants), `harness-workflows.test.ts`, A3 grader self-checks, A7/A8
results.

**Gaps.** F-2, F-3. No required checks on `main`; the nightly job is always red from K-2, which hides new failures.

**Proposed files and changes.**
- `.github/workflows/harness.yml`: a job that runs the grader self-checks with canned agent patches (no model call),
  and a check that fails when guidance files changed after the newest committed result file, so the owner knows a
  re-score is due. **Needs owner approval (workflow change).**
- `tests/harness-workflows.test.ts`: extended to keep the new job read-only and secret-free.
- Agent runs stay owner-started (they need a Copilot session); CI only checks and reminds.

**Tier.** T2 (classifier: `.github/workflows/**`).
**Depends on.** A7 (and A8 for the thresholds).

**Acceptance criteria.** The new job is read-only and credential-free (tested); a deliberate guidance change without a
new result is flagged; the owner has made the agreed checks required on `main`.

**Required tests.** Extended `tests/harness-workflows.test.ts`; the full T2 checks from `run-checks.mjs`.

**Human checkpoints.** Approve the workflow change. Set branch protection or a ruleset on `main` (only the owner can).
Decide how to handle K-2 so the nightly signal is useful again (fix the advisories or record an accepted exception).

**Out of scope.** Secrets or Copilot tokens in workflows; automatic agent runs in CI; auto-merge; upgrading action
versions (F-3) unless the owner adds it to this phase.

---

## Completion report (every phase)

Each phase ends with this report in the pull request and in the handoff:

- summary; tier (classifier output); invariants touched;
- files changed;
- every command run, with pass, fail and skip counts;
- what is enforced, what is only documented, and what is human-controlled;
- docs updated (`CHANGELOG`, `STATUS`, `AGENTIC-STATUS`, `AGENTIC-HANDOFF`); ADR yes or no;
- owner actions, and the exact start of the next phase.
