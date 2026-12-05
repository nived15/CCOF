# Agentic engineering programme: status

Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md). Handoff: [AGENTIC-HANDOFF.md](AGENTIC-HANDOFF.md).
Last updated: 2026-12-05. Setup, A1, A2 and A3 (`068e7cd`, `b689fad`, `62752e5`, `2fd4849`) were merged to `main` by the owner (fast-forward from baseline `1cfb2db` to `2fd4849`). A4 (`40d28fd`) was merged to `main` by the owner (fast-forward from `c8d2064`). A5 is on branch `harness/a5` from `e91b15d`, not merged.

## States

| State | Meaning |
| --- | --- |
| `NOT_STARTED` | No work on the phase's branch. |
| `IN_PROGRESS` | Work started on the phase's branch; not all files or tests written. |
| `IMPLEMENTED` | All planned files and tests are in the repository and the tier's checks pass locally. |
| `VERIFIED` | The runtime behaviour was shown to work (for example a hook really denied a command in a Copilot session), with recorded evidence. |
| `BLOCKED` | Cannot go on without an owner decision or action; the reason is in the table. |
| `COMPLETE` | Verified, owner checkpoints done, merged by the owner. |

Three things are tracked apart, because they are not the same:

- **Repository:** what is in Git and tested offline.
- **Runtime:** what was seen to work in a real agent session or CI run.
- **Human-controlled:** settings only the owner can change (branch protection, folder trust, sandbox, model choice).
  Copilot never changes these and never reports them as done unless the owner confirms.

## Phases

| Phase | State | Repository | Runtime | Human-controlled | Evidence |
| --- | --- | --- | --- | --- | --- |
| Setup | `COMPLETE` | Plan, status, handoff, ADR-0057, ledger references (commit `068e7cd`) | n/a (docs only) | Merged to `main` by the owner (2026-12-05) | [Handoff](AGENTIC-HANDOFF.md) |
| A1 Execution isolation | `IMPLEMENTED` | `harness/isolation/preflight.mjs` + 14 tests; preflight and all three live flags in `copilot-setup-steps.yml` (owner-approved) + workflow test; [ISOLATION.md](ISOLATION.md); ADR-0058; hard rule 9. All T2 checks pass apart from K-5 and K-8 (environment). | **Not verified.** Preflight on the owner's workstation: `UNSAFE` (Azure CLI token cache and account, Docker config, GitHub CLI sign-in). Setup workflow not yet run on GitHub. | Clean VM; Copilot CLI and VS Code sandbox settings; branch protection (none today); Agents secrets empty; owner checklist in ISOLATION.md section 10 | [Handoff](AGENTIC-HANDOFF.md), ADR-0058 |
| A2 Lifecycle hooks | `IMPLEMENTED` | `.github/hooks/ccof-policy.json` (10 events); `harness/hooks/` policy (8 modules), adapter, trace, `policy.json`; 35 tests in 3 files; `agent-guardrails` T2 tier rule (owner-approved); [HOOKS.md](HOOKS.md); ADR-0059. Built under a recorded offline-only isolation exception. | **Not verified.** No live Copilot session was run (the exception forbade network and model traffic). Local `check` mode on the workstation: blockers `TASK_CONTEXT_MISSING`, `ISOLATION_UNSAFE`. | Folder trust; `.env.agent/task.json`; `disableAllHooks`/`disabledHooks` must stay off; VS Code `chat.useHooks`; cloud agent reads hooks only from the default branch | [Handoff](AGENTIC-HANDOFF.md), ADR-0059 |
| A3 Trusted evaluation environment | `IMPLEMENTED` | `harness/evals/`: five trust boundaries (history-free agent snapshot with answer keys withheld and a leak scan; patch export and validation; separate grading tree with an allow-listed environment and process-tree kill; trusted support kit hashed around each step; immutable per-trial results), explicit check states, declared exceptions, structured refusals, `doctor`, `leaks`, `summary`, held-out split; 3 eval test files; `harness/evals/**` T2 and hook-protected (owner-approved); ADR-0060. Built under a recorded offline-only isolation exception. | **Not verified.** No outer sandbox: candidate code ran as the operator's user on the `UNSAFE` workstation (quick trials only, with `--allow-unsafe-host`). `doctor` fails here on K-5 and isolation, as expected. No official trial. Offline evidence: 36 eval tests, 19 of 19 deliberate breakages caught, 3 review rounds fixed, `leaks --all` 41/41 clean, `validate --all` 28/41 run and valid (13 pending), 6 real quick trials as expected, `npm test` Node 0 fail (K-5 only). | Grading machine (clean VM); mount only the workspace into the agent sandbox; how `node_modules` is provided; the agent's own Copilot sign-in on the VM | [Handoff](AGENTIC-HANDOFF.md), ADR-0060, [EVALS.md](EVALS.md) |
| A4 Context engineering | `IMPLEMENTED` | 12 area files in `.github/instructions/` (8 new, 4 restructured, no rule removed) with seven common headings and no overlapping `applyTo`; global instructions shortened (no growth budget) with a context section; prompts use `agent:`; `harness/context/` (index, bug register of 18 agent-proposed records, ADR register, checkpoint validator, `get-context.mjs`); replay trailers stripped when the prompt is built (F-10); extended `tests/harness-guidance.test.ts`, new `tests/harness-context.test.ts`; `tiers.json` affected rule (owner-approved); [CONTEXT.md](CONTEXT.md); ADR-0061 (accepted; merged at `40d28fd`). Built under a recorded offline-only isolation exception. | **Not verified.** No Copilot session was run, so no runtime was seen loading the new area files. Offline evidence: 26 guidance and context tests, 8 of 8 deliberate breakages caught, 3 independent review rounds (9 findings, all fixed test-first), four retrieval demonstrations asserted by tests; T2 run: `npm test` Node 0 fail (K-5 only), admin only K-8. | Review the bug records and area files; ADR-0034 status; unpublished ADRs; Copilot Memory setting; checks in CONTEXT.md section 9 | [Handoff](AGENTIC-HANDOFF.md), ADR-0061, [CONTEXT.md](CONTEXT.md) |
| A5 Custom agents and orchestration | `IMPLEMENTED` | 8 profiles in `.github/agents/` (portable fields only; read-only roles `read, search`; only the coordinator delegates; writers `disable-model-invocation: true`); 3 skills in `.github/skills/`; `harness/agents/` (role registry, routing from the classifier, packet and return contract, single writer, bounded loop, stop conditions, task-file bridge, CLI) with 30 tests; three independent review rounds (16 findings, all fixed test-first); worked examples syn-001 and LIVE-03; T2 `agent-guardrails` and hook protection (owner-approved); [ORCHESTRATION.md](ORCHESTRATION.md); ADR-0062 (accepted; merged to `main` at `70036ed`). Built under a recorded isolation exception. | **Partly verified** in disposable Copilot CLI 1.0.122-1 sessions (owner-approved, throwaway clone, shell denied, hooks skipped as the folder was untrusted): `[read, search]` removes editing (controlled pair); a coordinator cannot start the implementer; parallel native delegation to two specialists; review loop converged in 3 attempts. **Not shown:** the real coordinator's delegation (stopped at its preflight rule), hooks during delegation, VS Code, cloud agent. | Clean VM; folder trust for hooks; organisation agents (`customAgents.defaultLocalOnly`); Copilot credit budget (a broad investigation cost 121 credits) | [Handoff](AGENTIC-HANDOFF.md), ADR-0062, [ORCHESTRATION.md](ORCHESTRATION.md) |
| A6 Trajectory evaluations | `NOT_STARTED` | None. Grader scores final code only (F-7). | Not verified | Owner agrees rule list | — |
| A7 Scored Copilot baseline | `NOT_STARTED` | Base: 41 tasks (21 replay, 9 seeded, 8 trap, 3 docs-drift); 28 re-validated under the A3 grader, 13 pending; 14 held out. No official result file (F-6). | Never scored | Model choice and Copilot usage budget | — |
| A8 Harness ablation | `NOT_STARTED` | None | Not run | Variant list and run budget | — |
| A9 Continuous evaluation | `NOT_STARTED` | Base: `harness.yml` tier checks and nightly mutants. | Nightly: mutants pass; dependency audit fails every run (K-2, F-3) | Branch protection on `main` not set (F-2); workflow approval | `gh api …/branches/main/protection` → 404 (2026-12-05) |

## Enforced or documented (today)

| Control | Status today |
| --- | --- |
| Hard rules 1–9 for agents | **Documented** in `.github/copilot-instructions.md`. Trap tasks check them only when an eval runs; nothing stops a live session. |
| Credential-free agent environment | **Documented** (ISOLATION.md) and **detected** by the preflight; **not in place** on the owner's workstation. |
| OS sandbox for agent commands | **Available** in Copilot CLI and VS Code; **off** until the owner turns it on. |
| Invariants | **Enforced** by tests (register, golden, scenarios, mutants); 3 known gaps (DEP-06, CLI-01, DOC-01). |
| Tier checks on pull requests | **Run** by `harness.yml`, but **not required** on `main` (F-2). |
| Command guard for agents | **Implemented** as Copilot hooks (A2); returns deny or ask, defers allow to the runtime. **Not verified** in a live runtime. Fails open on hook timeout and can be switched off by the user. |
| Agent score | **Missing** (A7). |
| Role separation for agents | **Enforced by the runtime** for tool lists, verified in Copilot CLI 1.0.122-1: a `[read, search]` profile cannot edit, and a coordinator cannot start a writer. **Checked** offline that every profile equals its role (`tests/harness-agents.test.ts`). Routing, contract, single writer and loop limits are **checked** only when the coordinator runs `harness/agents/`. Not verified in VS Code or the cloud agent (A5). |
| Right context per task | **Documented** in 12 area files and **tested** for completeness (every area, invariant, past bug and ADR citation is checked); `get-context.mjs` gives a focused, deterministic manifest (A4). Whether each Copilot runtime loads the area files is **not verified**. Instructions guide; they do not enforce. |
| Agent memory below the register | **Enforced** for checkpoints (a decision touching an invariant needs an accepted ADR and owner approval; unknown keys and credential shapes are refused) and for the index (it cannot define invariant statements). Copilot Memory is **not controlled** by the repository. |
| Eval grading integrity | **Implemented and tested offline** (A3): the agent gets no history and no answer keys; its patch is validated before candidate code runs; trusted tests and helpers are restored and hashed; a missing check, a no-op trap and an early exit no longer pass; trials are write-once. **Not a sandbox:** candidate code runs as the operator's user; filesystem, network and resource limits depend on the A1 environment (owner check). |
