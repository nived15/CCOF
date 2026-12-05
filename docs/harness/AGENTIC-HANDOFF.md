# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decisions: [ADR-0057](../adr/0057-agentic-engineering-programme.md),
[ADR-0058](../adr/0058-execution-isolation.md), [ADR-0059](../adr/0059-copilot-lifecycle-hooks.md). Guides:
[ISOLATION.md](ISOLATION.md), [HOOKS.md](HOOKS.md).

## Current phase

**A2 — Lifecycle hooks: `IMPLEMENTED`, not `VERIFIED` and not `COMPLETE`.** The repository part is done and tested
offline. No Copilot runtime has loaded or run these hooks yet: that needs the owner's checklist in
`docs/harness/HOOKS.md` section 7, on a clean machine. **A1 is also still `IMPLEMENTED`**: its owner checklist
(`docs/harness/ISOLATION.md` section 10) is still open. Do not start A3 until the owner says so.

| Item | Value |
| --- | --- |
| Baseline commit | `1cfb2dbfb764fef821a90f3c6c8648ebf343df6e` (`main`) |
| Setup commit | `068e7cd` on `harness/agentic-setup` (local, not pushed, not merged) |
| A1 commit | `b689fad` on `harness/a1`, stacked on `harness/agentic-setup` (local, not pushed) |
| A2 branch | `harness/a2`, stacked on `harness/a1` (local, not pushed). A2 updates the A1 documents. Merge in order: setup, A1, A2. |
| Tier | T2 (`harness/tiers.json`, and the new `agent-guardrails` rule puts `.github/hooks/**`, `harness/hooks/**` and `harness/isolation/**` in T2). Invariants touched: none. |
| Date | 2026-12-05 |

## Isolation exception for A2 (recorded)

The A1 preflight on this workstation is still `UNSAFE` (exit 1): `~/.azure/msal_token_cache.bin`,
`~/.azure/azureProfile.json`, `~/.docker/config.json`, `%APPDATA%/GitHub CLI/hosts.yml`. The owner was asked and chose
**"recorded exception"**: continue A2 offline only. Rules kept in this session: no `az`, no `gh`, no network except
official documentation pages, no push, no live or paid traffic, no Copilot session started to test the hooks. Because
of this exception, runtime verification of the hooks is **pending**, not done.

## Implementation state

- **Programme setup:** plan, status, handoff, ADR-0057 (commit `068e7cd`).
- **A1:** preflight, tests, setup workflow, `ISOLATION.md`, ADR-0058, hard rule 9 (commit `b689fad`).
- **A2 delivered (uncommitted until the A2 commit below):**
  - `.github/hooks/ccof-policy.json`: native Copilot hooks file, version 1, 10 events (`sessionStart`, `sessionEnd`,
    `userPromptSubmitted`, `preToolUse`, `postToolUse`, `postToolUseFailure`, `subagentStart`, `subagentStop`,
    `agentStop`, `errorOccurred`), each with `bash` and `powershell` commands and `timeoutSec`.
  - `harness/hooks/copilot-hook.mjs`: entry point (always exits 0; any error in `preToolUse` prints a deny); `check`
    mode for the owner.
  - `harness/hooks/adapter-copilot.mjs`: the only file that knows the Copilot payload and response shapes.
  - `harness/hooks/policy/` (8 modules): runtime-independent policy — task context, canonical paths, shell parsing
    per dialect, command rules, file rules, tool rules, decision combining.
  - `harness/hooks/trace.mjs`: allow-listed session metadata in `.env.agent/trace/` (gitignored).
  - `harness/hooks/policy.json`: owner-reviewed lists (protected, generated, customer data, credential paths, operator
    scripts, documentation hosts). `harness/hooks/task.example.json`: the task file format.
  - Tests: `tests/harness-hooks-shell.test.ts`, `tests/harness-hooks-policy.test.ts`,
    `tests/harness-hooks-adapter.test.ts` (35 tests; the adapter tests start the real hook process).
  - `harness/tiers.json`: new T2 rule `agent-guardrails` (approved by the owner), and its affected tests.
  - `docs/harness/HOOKS.md`, ADR-0059, a short rule in `.github/copilot-instructions.md`, and the ledger updates.

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| Policy modules know nothing about Copilot; one adapter maps the payload | Other runtimes (VS Code local harness, later A5 agents) can get their own adapter without touching the rules. |
| The hook never answers `allow`; it prints nothing and lets the native approval run | A hook that approves would remove the human prompt. Only `deny` and `ask` are returned. |
| Errors in `preToolUse` deny; the process always exits 0 | Copilot treats a crash as a deny, but a clean deny with a reason code is easier to read and test. |
| Shell commands are parsed per dialect (bash, PowerShell, cmd), with canonical paths | The task forbids substring matching only. Nested `-Command`, `cmd /c`, `eval`, substitutions and `cd` are followed. |
| Anything the parser cannot follow is `ask` or `deny`, never allow | A parser can never cover every shell trick; uncertainty must reach the human. |
| No task file → reads only | The owner must approve scope (`.env.agent/task.json`) before any write or shell. |
| Unsafe preflight without a recorded exception → shell, write and network denied (`ISOLATION_UNSAFE`) | A1's boundary stays required; hooks do not replace it. |
| `git push`, `merge`, `remote`, `config` can never be approved in the task file | Hard rule 7: only the human pushes or merges. |
| Trace stores allow-listed fields only, changed files only inside `writePaths` | The review found that file names outside scope could leak a secret. |
| Timeouts: 15 s `preToolUse`, 20 s session events, 10 s others; stdin and git limited to 3 s | Copilot fails **open** on a timeout, so the hook must finish well inside it. |
| ADR number 0059 | Next unique number after 0058. |

## Files changed in A2

- New: `.github/hooks/ccof-policy.json`; `harness/hooks/copilot-hook.mjs`, `adapter-copilot.mjs`, `trace.mjs`,
  `policy.json`, `task.example.json`, `index.mjs`, `index.d.mts`; `harness/hooks/policy/decision.mjs`,
  `task-context.mjs`, `path-policy.mjs`, `shell-parse.mjs`, `shell-rules.mjs`, `command-table.mjs`, `file-rules.mjs`,
  `tool-policy.mjs`; `tests/harness-hooks-shell.test.ts`, `tests/harness-hooks-policy.test.ts`,
  `tests/harness-hooks-adapter.test.ts`; `docs/harness/HOOKS.md`; `docs/adr/0059-copilot-lifecycle-hooks.md`.
- Edited: `harness/tiers.json`, `tests/harness-tiers.test.ts` (3 new sample paths, all T2),
  `.github/copilot-instructions.md`, `docs/harness/AGENTIC-PLAN.md`, `docs/harness/AGENTIC-STATUS.md`,
  `docs/harness/AGENTIC-HANDOFF.md`, `docs/STATUS.md`, `docs/CHANGELOG.md`, `docs/ROADMAP.md`.

## Tests executed and actual results (2026-12-05, Windows, Node v26.13.0, live flags `0`)

| Command | Result |
| --- | --- |
| `node --test tests/harness-hooks-shell.test.ts tests/harness-hooks-policy.test.ts tests/harness-hooks-adapter.test.ts` | 35 pass, 0 fail (13 + 10 + 12), with the default `TEMP` and with `TEMP` inside the repository (as `npm test` sets it) |
| Independent code review, 3 rounds (code-review agent) | Round 1: 9 fail-open findings, 32 reproduced cases allowed before the fix, 0 after. Round 2: 8 findings, 17 of 18 cases allowed before, 0 after. Round 3: 3 classes, 3 cases allowed before, 0 after. Every case was added as a test that failed first. Round 3 still found issues, so more parser bypasses are likely. |
| Six deliberate breakages of the final code (each on a restored copy) | Each caught by at least one test; every file restored |
| `node harness/run-checks.mjs --base main` (T2, 17 checks, final code before the last test fix, 404 s) | 15 pass; `npm test` and the admin suite fail as below |
| — docs Node tests / portal guide / manual guide | 60 pass / pass / pass |
| — typecheck | pass |
| — `harness-invariants` + `harness-tiers` | 16 pass |
| — affected tests (hooks, preflight, tiers, workflows) | 49 pass (hooks + preflight), 8 tiers, 6 workflows |
| — `npm test`, Node suites | 1534 tests: 1527 pass, **1 fail**, 6 skipped. The failure was a hook test that assumed the temporary folder is outside the repository and did not quote a path with spaces; fixed in the test (quoted path), not in the policy. Re-run below. |
| — `npm test`, PowerShell suites | 1 FAIL: `Test-QuickstartSeed.ps1` (`python3` Store alias, K-5, known) |
| — `npm --prefix admin test` | 220 tests: 219 pass, 1 fail (K-8, path with spaces; unchanged since A1, no admin file changed) |
| — `npm --prefix client test` | 80 tests: 79 pass, 1 skipped |
| — golden (5 suites) / version skew | 14 pass / 4 pass |
| `npm test` re-run after the test fix | Node 1528 pass, 0 fail; PowerShell only K-5 (details below) |
| `npx tsc -p tsconfig.typecheck.json` after the fix | pass |
| `node harness/hooks/copilot-hook.mjs check` on this workstation | Blockers `TASK_CONTEXT_MISSING`, `ISOLATION_UNSAFE` (expected: no task file, unsafe preflight) |

Final `npm test` (after the test fix, 326 s): Node suites 1534 tests, **1528 pass, 0 fail**, 6 skipped (live);
PowerShell suites 49 files, 635 PASS lines, 1 FAIL: `Test-QuickstartSeed.ps1` (`python3` Store alias, K-5, known).
Exit code 1 only because of K-5.

Not run: any Copilot session with these hooks loaded (CLI, VS Code or cloud agent); anything live; any Azure or
GitHub command; the eval bank; the mutants.

## Known limitations

- **Not verified in a runtime.** Event names, payload fields and the response shape follow the official documentation
  (Copilot CLI 1.0.121-2 built-in docs, GitHub Docs, VS Code docs), but no runtime has run them.
- **Timeouts fail open** in Copilot. A slow machine could let a tool call through.
- **Hooks can be switched off** by the user (`disableAllHooks`, `disabledHooks`, VS Code `chat.useHooks`, folder
  trust). The cloud agent reads hooks only from the default branch, so nothing applies there until A2 is merged.
- `additionalContext` from `sessionStart` is documented by GitHub but not by the CLI build docs; it may be ignored.
- The VS Code **local** harness (Claude-format hooks) is not supported; only the Copilot-format file.
- The shell parser is a best effort; three review rounds kept finding bypasses. The outer sandbox (A1) is the boundary.
- This session itself ran without isolation, under the recorded exception.
- K-5, K-7 and K-8 environment issues remain.

## Owner actions

1. Finish the A1 checklist (`docs/harness/ISOLATION.md` section 10) on a clean VM; record it here.
2. On that VM, run the hooks checklist (`docs/harness/HOOKS.md` section 7) in a disposable Copilot CLI session with
   synthetic denied operations only; record CLI version, results and date here. Then A2 may become `VERIFIED`.
3. Review `harness/agentic-setup`, `harness/a1`, `harness/a2`; say whether Copilot may push and open pull requests.
4. Set branch protection on `main` with required checks; decide on a second reviewer for `.github/hooks/**` and
   `harness/hooks/**` (no CODEOWNERS reviewer is possible with one collaborator).
5. Decide whether to fix K-8 in a separate T1 change.

## Next phase and exact starting instructions

**Next: A3 — Trusted evaluation environment**, only after the owner has reviewed A2 and says to start. Start a new
session on the clean VM and say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/ISOLATION.md`,
> `docs/harness/HOOKS.md` and the A3 section of `docs/harness/AGENTIC-PLAN.md`. Run
> `node harness/isolation/preflight.mjs` and stop if it does not exit 0. Write `.env.agent/task.json` from
> `harness/hooks/task.example.json` for phase A3 and run `node harness/hooks/copilot-hook.mjs check`. Do phase **A3**
> only, on a new branch `harness/a3` from the merged A2 (or stacked on `harness/a2` if not merged). Write the failing
> self-check first (an agent change to `tests/helpers/**` must not make a hidden test pass). Run every check
> `node harness/run-checks.mjs --base main --dry-run` lists. Stop at the A3 human checkpoint, write the completion
> report, and update this handoff.
