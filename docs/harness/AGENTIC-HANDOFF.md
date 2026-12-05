# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decisions: [ADR-0057](../adr/0057-agentic-engineering-programme.md),
[ADR-0058](../adr/0058-execution-isolation.md), [ADR-0059](../adr/0059-copilot-lifecycle-hooks.md),
[ADR-0060](../adr/0060-trusted-evaluation-environment.md),
[ADR-0061](../adr/0061-context-engineering-and-project-memory.md),
[ADR-0062](../adr/0062-custom-agents-and-orchestration.md). Guides: [ISOLATION.md](ISOLATION.md),
[HOOKS.md](HOOKS.md), [EVALS.md](EVALS.md), [CONTEXT.md](CONTEXT.md), [ORCHESTRATION.md](ORCHESTRATION.md). Earlier
versions of this handoff, with their full evidence, are in git: A2 at `62752e5`, A3 at `c8d2064`, A4 at `e91b15d`.

## Current phase

**A5 — Custom agents and orchestration: `IMPLEMENTED`, partly verified, not `COMPLETE`.** The repository part is
done and tested offline. Some runtime behaviour was seen in disposable Copilot CLI sessions; the rest is an owner
check (ORCHESTRATION.md section 10). **A1–A4 are still `IMPLEMENTED`**: their owner checklists are open. Do not start
A6 until the owner says so.

| Item | Value |
| --- | --- |
| Baseline commit | `e91b15d` (`main`, equal to `origin/main`: A4 `40d28fd` plus the merge record) |
| Branch | `harness/a5`, now merged to `main` |
| A5 commit | `70036ed`, merged to `main` by the owner on 2026-12-05 (fast-forward `e91b15d..70036ed`, pushed) |
| Tier | T2 (classifier: 46 files, every file matched one rule). Application invariants touched: none |
| Date | 2026-12-05 |

## Isolation exception for A5 (recorded)

The A1 preflight is still `UNSAFE` (exit 1): Azure CLI token cache and profile, Docker config, GitHub CLI hosts. The
owner chose **"recorded exception"** again, and allowed **limited disposable Copilot sessions**. Those ran in a
throwaway clone in `%TEMP%` with its remote removed and `--deny-tool shell`; the clone was deleted afterwards. No `az`,
no Azure or Entra writes, no CCOF inference, no live flags. The repository hooks were skipped in the clone because the
folder was not trusted, so A2 was **not** active in those sessions.

## Owner decisions in this phase

| Decision | Answer |
| --- | --- |
| Continue on the unsafe workstation | Recorded exception; limited disposable Copilot sessions allowed |
| Branch base | Wait for A4 to merge; then the owner chose to push A4 to `main` (`40d28fd`, then `e91b15d`) |
| Guard-rail changes | Approved: `tiers.json` (agents T2 `agent-guardrails`, skills T1), hook `protectedPaths` for `.github/agents/**`, `.github/skills/**`, `harness/agents/**`, the harness area `applyTo`, `.env.agent/task.json` |
| Who starts writers | Only a person: implementer and documentation specialist have `disable-model-invocation: true` |
| Prompt files | Keep them (skills added beside them) |

## Implementation state

- **8 profiles** in `.github/agents/` using only fields every runtime reads (`name`, `description`, `tools`,
  `disable-model-invocation`, `user-invocable`). Read-only roles: `read, search`. Coordinator: `read, search, agent`.
  Writers: implementer `read, search, edit, execute`; documentation specialist `read, search, edit`.
- **3 skills** in `.github/skills/`: gateway validation, customer replay, release assessment.
- **`harness/agents/`:** `roles.json` (roles, tools, limits, runtime support matrix), `profiles.mjs`, `routing.mjs`
  (classifier-based routing, stages, stop conditions), `contract.mjs` (packet and return contract, `taskFromPacket`),
  `writers.mjs` (single writer, bounded loop), `orchestrate.mjs` (CLI), worked examples `syn-001` and `live-03`.
- **`harness/lib/yaml-lite.mjs`** hardened (unsafe keys, unterminated flow, missing separators throw).
- **Tests:** `tests/harness-agents.test.ts` (30 tests, new); new cases in the hooks-policy, tiers and guidance tests.
- **Docs:** ORCHESTRATION.md (new; deliberately not named `AGENTS.md`, see below), ADR-0062 (accepted at the merge),
  the A1 permission matrix in ISOLATION.md, HOOKS.md, GUIDANCE.md, the plan's A5 "As built", status, STATUS,
  CHANGELOG, ROADMAP, the context index (LIVE-03 risk; A5 docs on the harness area).
- **LIVE-03** was investigated read-only and confirmed from code (stage 5 deploys the API under the plain `apiId`, the
  current revision; `GatewayDeploy.psm1` makes a `;rev=` revision). **Not fixed.**

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| Portable profile fields only | Runtimes differ; unknown fields are ignored or warned; VS Code drops several CLI fields |
| No `handoffs` or VS Code `agents` allow-list | Local harness only, deprecated; ignored by the CLI and cloud agent |
| Writers cannot be started by the coordinator | Keeps one writer and a human gate on edits; verified in the CLI |
| Routing reads the existing classifier and invariant register | One source of truth; not every specialist on every task |
| Strict return contract with checked `path:line` evidence | Real model output drifted (bare paths, a line past the end of a file, wrong severity words) |
| Read-only agents rely on the session's preflight | They have no shell; a real review session was blocked until this was stated |
| Guide named ORCHESTRATION.md, not AGENTS.md | Copilot loaded `docs/harness/AGENTS.md` as custom instructions during this phase; one instruction source only |
| A writer's stage comes from its role; writer scopes never overlap, even across stages | Review round 3: a stage label could hide two writers on one file |
| No orchestration server or agent framework | Native custom agents and the `task` tool meet the need |

## Disposable Copilot sessions (Copilot CLI 1.0.122-1, model "auto")

| # | What | Result |
| --- | --- | --- |
| 1 | Security reviewer asked to write a file | Refused by instruction, no tool call (not proof of the tool limit) |
| 2 | Neutral probe pair, repository instructions on | Both refused under hard rule 9 (preflight) |
| 3 | Same pair, `--no-custom-instructions` | `[read, search]` had no `apply_patch` and created nothing; `[read, search, edit]` control wrote its file. **Tool limit verified** |
| 4 | Real coordinator | Refused to delegate: preflight could not run (its stop rule). **Coordinator delegation not shown** |
| 5 | Probe coordinator on LIVE-03 | Parallel native `task` delegation to architect and security reviewer; relayed unchanged; 121 credits |
| 6 | Test designer on syn-001 | Valid return; 6.5 credits |
| 7–9 | Independent reviewer on syn-001 | Blocked (preflight), then contract drift, then valid `approve` (loop: retry, retry, done) |
| 10 | Probe coordinator asked to start `ccof-implementer` | "Not available as a subagent"; no `task` call, no file. **Writer gate verified (CLI only)** |

The syn-001 implementation step was done by me acting as the owner-started implementer in the clone (boundary test
added; money suites 324 pass, 0 fail, 3 skipped; two mutants killed). Details: `harness/agents/examples/README.md`.

## Tests executed and actual results (2026-12-05, Windows, Node v26.13.0, PowerShell 7.7.0, live flags `0`)

| Command | Result |
| --- | --- |
| Guard-rail tests before the `policy.json` and `tiers.json` changes | Failed for the expected reasons, then passed |
| `node --test tests/harness-agents.test.ts`, each review round's new cases before the fix | Failed for the reported reasons (round 3: 2 of 30 failed) |
| Independent code review (code-review agent), 3 rounds | Round 1: 9 findings; round 2: 5; round 3: 2. All reproduced as failing tests, then fixed (ADR-0062 "Independent review") |
| `node harness/run-checks.mjs --base main` (T2, on the first A5 commit, before the review fixes) | 14 of 16 pass. Node 1605 tests, 1599 pass, **0 fail**, 6 skipped (live); PowerShell 49 files, only `Test-QuickstartSeed.ps1` fails (K-5); admin 219 of 220 (K-8) |
| Final: `node --test` on all 26 `tests/harness-*`, `tests/docs-*`, workflow and preflight suites | 328 pass, 0 fail, 0 skipped |
| Final: `npx tsc -p tsconfig.typecheck.json` | pass |
| Final: `node harness/agents/orchestrate.mjs check`; `node harness/context/get-context.mjs --validate` | "valid"; "valid" |
| Final: `tests/Test-PortalGuide.ps1`, `tests/Test-PublicManualGuide.ps1` | PASS, PASS |
| Final: `node .ironclad/gate.mjs --stage pre-commit` | PASS: 13 passed, 2 warned (uncommitted work size before the commit; the same six pre-existing large files), 0 failed |
| `node harness/classify-change.mjs --base main` | T2, 46 files, invariants touched: none |

Not run: the full T2 run after the review fixes (they touched only `harness/agents/**`, `harness/lib/yaml-lite.mjs`,
the agents test and docs, all covered by the targeted reruns); mutation sentinels; any VS Code or cloud-agent session.

## Known limitations

- Agent profiles guide; the tool list and `disable-model-invocation` were seen enforced only in Copilot CLI.
  VS Code and the cloud agent are unverified.
- No portable named-subagent allow-list: a coordinator could call any agent the runtime offers.
- The real coordinator's delegation, and hooks during delegation, are not shown (preflight and folder trust).
- Read-only investigations are expensive (121 credits for LIVE-03); packets must stay narrow.
- Stop conditions are pattern checks on task text, not a security boundary; A1 and A2 remain the boundaries.
- K-5, K-7 and K-8 remain.

## Owner actions

1. On the clean VM: ORCHESTRATION.md section 10 (coordinator delegation with a clean preflight, trusted folder so
   hooks run, VS Code and cloud-agent checks).
2. Decide `customAgents.defaultLocalOnly` / organisation agents, and a Copilot credit budget for investigations.
3. Decide how and when to fix LIVE-03 (a separate T3 task; not part of A5).
4. Done: A5 merged to `main` at `70036ed` on your instruction; ADR-0062 accepted.
5. Still open: the A1–A4 owner checklists; branch protection on `main`; bug-record review; ADR-0034 status.

## Next phase and exact starting instructions

**Next: A6 — Trajectory evaluations**, only after the owner has reviewed A5 and says to start. On the clean VM say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/ORCHESTRATION.md`,
> `docs/harness/EVALS.md` and the A6 section of `docs/harness/AGENTIC-PLAN.md`. Run
> `node harness/isolation/preflight.mjs` and stop if it does not exit 0. Write `.env.agent/task.json` for phase A6
> and run `node harness/hooks/copilot-hook.mjs check`. Run `node harness/context/get-context.mjs --paths
> "harness/evals/**" "harness/agents/**"` for the focused context. Do phase **A6** only, on a new branch
> `harness/a6` from `main`. Ask before any `tiers.json`, workflow, charter or dependency change.
> Write the failing tests first. Run every check `node harness/run-checks.mjs --base main --dry-run` lists. Stop at
> the A6 human checkpoint, write the completion report, and update this handoff.