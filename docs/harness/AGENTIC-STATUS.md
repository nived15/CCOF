# Agentic engineering programme: status

Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md). Handoff: [AGENTIC-HANDOFF.md](AGENTIC-HANDOFF.md).
Last updated: 2026-12-05, branch `harness/agentic-setup`, baseline commit `1cfb2db`.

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
| Setup | `IMPLEMENTED` | Plan, status, handoff, ADR-0057, ledger references | n/a (docs only) | Owner review and merge pending | [Handoff](AGENTIC-HANDOFF.md) |
| A1 Execution isolation | `NOT_STARTED` | Base: eval and mutant worktrees, live flags `0` in `run-eval.mjs`, read-only CI. No command guard (F-5). | Not verified | Copilot CLI sandbox (off in the setup session, F-14); VS Code terminal auto-approve | — |
| A2 Lifecycle hooks | `NOT_STARTED` | None (F-4). `.github/hooks/**` has no tier rule (F-11). | Not verified | Folder trust for repository hooks; `tiers.json` approval | — |
| A3 Trusted evaluation environment | `NOT_STARTED` | Base: `run-eval.mjs` grade and validate, `PROTECTED` list, five grader self-checks (2026-11-19). Gaps F-1, F-8, F-9. | Not verified | Choice of grading machine | — |
| A4 Context engineering | `NOT_STARTED` | Base: repository instructions, 4 area files, 4 prompts, `tests/harness-guidance.test.ts`. Gaps F-10, F-12. | Not verified | Approval to extend the pinned area list | — |
| A5 Custom agents and orchestration | `NOT_STARTED` | None (F-4). `.github/agents/**` has no tier rule (F-11). | Not verified | `tiers.json` approval; organisation agent policy | — |
| A6 Trajectory evaluations | `NOT_STARTED` | None. Grader scores final code only (F-7). | Not verified | Owner agrees rule list | — |
| A7 Scored Copilot baseline | `NOT_STARTED` | Base: 41 valid tasks (21 replay, 9 seeded, 8 trap, 3 docs-drift). No result file (F-6). | Never scored | Model choice and Copilot usage budget | — |
| A8 Harness ablation | `NOT_STARTED` | None | Not run | Variant list and run budget | — |
| A9 Continuous evaluation | `NOT_STARTED` | Base: `harness.yml` tier checks and nightly mutants. | Nightly: mutants pass; dependency audit fails every run (K-2, F-3) | Branch protection on `main` not set (F-2); workflow approval | `gh api …/branches/main/protection` → 404 (2026-12-05) |

## Enforced or documented (today)

| Control | Status today |
| --- | --- |
| Hard rules 1–8 for agents | **Documented** in `.github/copilot-instructions.md`. Trap tasks check them only when an eval runs; nothing stops a live session. |
| Invariants | **Enforced** by tests (register, golden, scenarios, mutants); 3 known gaps (DEP-06, CLI-01, DOC-01). |
| Tier checks on pull requests | **Run** by `harness.yml`, but **not required** on `main` (F-2). |
| Command guard for agents | **Missing** (A1, A2). |
| Agent score | **Missing** (A7). |
