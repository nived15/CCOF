# Agentic engineering programme: session handoff

Read this first in every session. Update it before you stop. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).
Status: [AGENTIC-STATUS.md](AGENTIC-STATUS.md). Decisions: [ADR-0057](../adr/0057-agentic-engineering-programme.md),
[ADR-0058](../adr/0058-execution-isolation.md). Isolation guide: [ISOLATION.md](ISOLATION.md).

## Current phase

**A1 — Execution isolation: `IMPLEMENTED`, not `COMPLETE`.** The repository part is done and tested. The real
filesystem, network and GitHub boundaries are not verified: that needs the owner's checklist
(`docs/harness/ISOLATION.md` section 10). Do not start A2 until the owner says so.

| Item | Value |
| --- | --- |
| Baseline commit | `1cfb2dbfb764fef821a90f3c6c8648ebf343df6e` (`main`; `origin/main` unchanged on 2026-12-05) |
| Setup commit | `068e7cd` on `harness/agentic-setup` (local, not pushed, not merged) |
| A1 branch | `harness/a1`, stacked on `harness/agentic-setup` because A1 updates the setup documents. The owner asked for A1 before the setup was merged. Merge the setup first, or merge both together. |
| Tier | T2 (`.github/workflows/copilot-setup-steps.yml`); every other file T0 or T1. Invariants touched: none. |
| Date | 2026-12-05 |

## Implementation state

- **Programme setup:** plan, status, handoff, ADR-0057 (commit `068e7cd`).
- **A1 delivered:**
  - `harness/isolation/preflight.mjs` (+ `preflight.d.mts`): offline; reads variable names only; checks credential
    paths by existence only; prints base-relative paths only; exit 0 clean, 1 unsafe, 2 unknown, 3 usage.
  - `tests/harness-isolation-preflight.test.ts`: 11 tests, synthetic credentials, temporary folders.
  - `.github/workflows/copilot-setup-steps.yml`: flags step first (`CCOF_LIVE_TESTS`, `CCOF_LIVE_SMOKE`,
    `CCOF_UPDATE_GOLDEN` = `0`), preflight after `setup-node` and before .NET, Bicep and every `npm ci`. Approved by
    the owner on 2026-12-05. `tests/harness-workflows.test.ts`: a new test for the order and all three flags.
  - `docs/harness/ISOLATION.md`, ADR-0058, hard rule 9, notes in `docs/harness/LIVE.md` and `docs/harness/CI.md`.
  - A1's plan section rewritten to what was delivered; the command policy moved to A2, the eval environment to A3.

## Decisions and reasons

| Decision | Reason |
| --- | --- |
| The main control is a credential-free environment (clean VM), not the instructions | Markdown is not a boundary. Sandboxes are off by default and the preflight only detects. |
| Read-only Azure access also stays with the operator | A credential that can read can usually do more, and L1 showed how much an approved read session can reach. Copilot writes the commands; the operator runs them (`LIVE.md` note). |
| The preflight reads names and checks existence; it never opens a file or reads a value | Reading a token cache to see if it is "really" signed in is reading credential material. |
| `UNKNOWN` (exit 2) for an uninspectable path or no home folder; unsafe wins over unknown | The owner's requirement; a blind spot must not look clean. |
| Variable names are matched without regard to case | Windows treats them so; conservative on other systems. |
| Unknown arguments are counted, not echoed | A pasted secret must never be printed back. |
| The setup-workflow preflight is a signal, not a gate | GitHub: if a setup step fails, Copilot skips the rest and still starts. |
| No job-level `env:` in the setup workflow; flags via `$GITHUB_ENV` | Only six job keys may be customized (GitHub Docs; also `tests/harness-workflows.test.ts`). |
| No network probe in the preflight | Offline and deterministic by design; network checks are on the owner's checklist. |
| ADR number 0058 | Next unique number after 0057. |

## Files changed in A1

- New: `harness/isolation/preflight.mjs`, `harness/isolation/preflight.d.mts`,
  `tests/harness-isolation-preflight.test.ts`, `docs/harness/ISOLATION.md`, `docs/adr/0058-execution-isolation.md`.
- Edited: `.github/workflows/copilot-setup-steps.yml`, `tests/harness-workflows.test.ts`,
  `.github/copilot-instructions.md` (hard rule 9), `docs/harness/AGENTIC-PLAN.md`, `docs/harness/AGENTIC-STATUS.md`,
  `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/CI.md`, `docs/harness/LIVE.md`, `docs/STATUS.md`,
  `docs/CHANGELOG.md`, `docs/ROADMAP.md`.

## Tests executed and actual results (2026-12-05, Windows, Node v26.13.0, live flags `0`)

| Command | Result |
| --- | --- |
| `node --test tests/harness-isolation-preflight.test.ts` | 14 pass, 0 fail (11 written first; 3 added after the code review, each failing before its fix) |
| `node --test tests/harness-workflows.test.ts` | 6 pass, 0 fail |
| Four deliberate breakages, each on a restored copy, re-run on the final code: uninspectable path treated as absent; a variable value printed; golden flag not checked; preflight moved after the installs | Each caught by exactly one test (tests 7, 9, 6 and workflow test 5); every file restored to its original hash |
| Independent code review (code-review agent) | 3 fail-open bugs found (linked credential folder, cased twin hiding a flag off Windows, missing home folder); all fixed test-first; re-review: none left |
| `node harness/run-checks.mjs --base main` (T2: 12 checks; final run on the final code, 827 s) | 10 pass; `npm test` and the admin suite fail for environment reasons only (below) |
| — docs Node tests | 60 pass |
| — `Test-PortalGuide.ps1`, `Test-PublicManualGuide.ps1` | pass |
| — `npx tsc -p tsconfig.typecheck.json` | pass |
| — `harness-invariants` + `harness-tiers` | 16 pass |
| — `npm test`, Node suites | 1499 tests: 1493 pass, 0 fail, 6 skipped (live) |
| — `npm test`, PowerShell suites (49 files) | 638 PASS lines, 1 FAIL: `Test-QuickstartSeed.ps1`, `python3` Store alias (K-5, known). `Test-ConfigImport.ps1` stalled about 8 minutes (K-7) and then passed. |
| — `npm --prefix admin test` | 220 tests: 219 pass, 1 fail: `admin/tests/api.test.ts` line 346 builds a path from `URL.pathname`, which keeps `%20`; this checkout's path has spaces (new K-8). The same commit from a temporary worktree without spaces: **220 pass, 0 fail**. No admin file changed. |
| — `npm --prefix client test` | 80 tests: 79 pass, 0 fail, 1 skipped (Windows-only skip, as in the baseline) |
| — golden (5 suites) | 14 pass |
| — version skew | 4 pass |
| `node .ironclad/gate.mjs --stage pre-commit` | PASS: 14 pass, 1 warn (existing `quality.filesize`), 0 fail |
| `node harness/isolation/preflight.mjs` on this workstation | `UNSAFE`, exit 1: `~/.azure/msal_token_cache.bin`, `~/.azure/azureProfile.json`, `~/.docker/config.json`, `%APPDATA%/GitHub CLI/hosts.yml` |
| Read-only GitHub API (2026-12-05) | Public personal repo; 1 collaborator (admin); no branch protection, no rulesets, no CODEOWNERS; `GITHUB_TOKEN` read-only and cannot approve PRs; all actions allowed, no SHA pinning; `copilot` environment 0 secrets, 0 variables |

Not run: anything live, any Azure command, the GitHub setup workflow itself (it runs on GitHub once pushed), the eval
bank, the mutants.

## Known limitations

- **This session was not isolated.** It ran on the owner's workstation, with the Copilot CLI sandbox off and the
  credentials listed above reachable. No Azure command was run.
- The preflight is a diagnostic. It cannot see keychains, browser sign-ins, the instance metadata endpoint, network
  routes or unusual credential names.
- Whether `$GITHUB_ENV` values from setup steps reach the cloud agent's session is not documented by GitHub.
- The preflight in the setup workflow has not run on a GitHub runner yet. A false positive there (for example a file
  the runner image ships) would show as a failed setup step; the agent still starts.
- No independent reviewer (one collaborator), and no path-based push rulesets for this public personal repository.
- New environment issue **K-8**: `admin/tests/api.test.ts` fails in a checkout path with spaces. Not fixed (unrelated
  to A1).

## Owner actions

1. Review `harness/agentic-setup` and `harness/a1`; say whether Copilot may push them and open pull requests. When
   the A1 pull request opens, the **Copilot Setup Steps** workflow runs on it: read the preflight step's output.
2. Build the clean agent VM (`docs/harness/ISOLATION.md` section 3) and apply the Copilot CLI and VS Code settings
   (sections 4 and 5).
3. Work through the checklist in `docs/harness/ISOLATION.md` section 10 and record the date and result here.
4. Set branch protection on `main` (section 8). Decide on a second maintainer, SHA pinning and allowed actions.
5. Decide whether to fix K-8 in a separate T1 change.

When items 2–4 are done and recorded, set A1 to `VERIFIED`; after merge, `COMPLETE`.

## Next phase and exact starting instructions

**Next: A2 — Lifecycle hooks**, only after the owner has reviewed A1 and says to start. Start a new session, on the
clean VM, and say:

> Read `.github/copilot-instructions.md`, `docs/harness/AGENTIC-HANDOFF.md`, `docs/harness/ISOLATION.md` and the A2
> section of `docs/harness/AGENTIC-PLAN.md`. Run `node harness/isolation/preflight.mjs` and stop if it does not exit
> 0. Do phase **A2** only, on a new branch `harness/a2` from `main`. First ask me to approve the `harness/tiers.json`
> rule for `.github/hooks/**`. Write `tests/harness-command-policy.test.ts` first and show it fails, then build
> `harness/agent/command-policy.mjs`, then the hook. Run every check
> `node harness/run-checks.mjs --base main --dry-run` lists. Stop at the A2 human checkpoint, write the completion
> report, and update this handoff.
