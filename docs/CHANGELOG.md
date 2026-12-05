# Change log

## 2026-12-05 — Agentic A5 merged to main

- The owner merged A5 to `main` (fast-forward `e91b15d..70036ed`, pushed). ADR-0062 is now accepted.
  Runtime checks in a clean VM, VS Code and the cloud agent are still to be done (`docs/harness/ORCHESTRATION.md` section 10).

## 2026-12-05 — Agentic A5: custom agents and orchestration

- **Custom agents** in `.github/agents/`: `ccof-coordinator`, `ccof-solution-architect`, `ccof-security-reviewer`,
  `ccof-finops-specialist`, `ccof-test-designer`, `ccof-independent-reviewer`, `ccof-implementer`,
  `ccof-documentation-specialist`. Only portable fields; read-only roles have `read, search`; only the coordinator
  delegates; writers have `disable-model-invocation: true`.
- **Skills** in `.github/skills/`: `ccof-gateway-validation`, `ccof-customer-replay`, `ccof-release-assessment`.
- **`harness/agents/`**: `roles.json` (roles, tools, limits, runtime support), routing and stop conditions from the
  classifier, the `ccof-return-v1` packet and return contract, single-writer and scope checks, the bounded
  evaluator loop, and `orchestrate.mjs` (`check`, `route`, `packets`, `check-packet`, `check-return`, `check-pair`,
  `check-scopes`, `next`, `task-file`). Worked examples: a synthetic task and a read-only LIVE-03 investigation.
- **Guard rails** (owner-approved): agents and `harness/agents/**` are T2 and hook-protected; skills T1; the harness
  area file covers agents and skills.
- **Tests:** new `tests/harness-agents.test.ts` (16); hook and tier tests extended.
- Docs: `docs/harness/ORCHESTRATION.md` (not named `AGENTS.md`: Copilot loads any `AGENTS.md` as instructions), ADR-0062 (proposed until merged), the A1 permission matrix, HOOKS.md, GUIDANCE.md.
  `LIVE-03` added to the context index.

## 2026-12-05 — Agentic A4 merged to main

- The owner had A4 (`40d28fd`) pushed to `main` as a fast-forward from `c8d2064`. ADR-0061 is accepted.
  Runtime loading of the area files is still to be verified (`docs/harness/CONTEXT.md` section 9).

## 2026-12-05 — Agentic A4: context engineering and project memory

- **Area instructions:** eight new files in `.github/instructions/` (resolver, sync, contracts, admin API, admin UI,
  client, analytics, harness). The four existing files now use the same seven headings; no rule was removed. `money`
  also covers `src/usage/**`.
- **Global instructions** are shorter than before and must not grow; new "Find the right context" section with the
  trust order; rule 7 typo fixed. Prompt files use `agent:` instead of `mode:`.
- **Context retrieval:** `harness/context/get-context.mjs` prints a focused manifest for task paths, invariant IDs or
  a checkpoint, and validates the context system (`--validate`). New `harness/context/index.json`, `bugs.json`
  (18 records), `checkpoint.example.json` and small modules (`adr.mjs`, `checkpoint.mjs`, `retrieve.mjs`,
  `validate.mjs`).
- **ADRs:** both ADR-0048 files keep their names and gain a number note; new duplicates and unknown ADR citations fail
  a test; 20 unpublished ADR numbers are declared. ADR-0061 (proposed until merged).
- **Evals:** the agent's prompt drops commit trailers (F-10); task files are unchanged.
- **Tests:** `tests/harness-guidance.test.ts` extended (12 areas, headings, overlap, coverage, ADR citations, bug
  learning, size budget, prompt key); new `tests/harness-context.test.ts`; a trailer test in
  `tests/harness-evals-units.test.ts`. Owner-approved `tiers.json` affected rule.
- Guide: `docs/harness/CONTEXT.md`.

## 2026-12-05 — Agentic setup, A1, A2 and A3 merged to main

- The owner had the four commits (`068e7cd`, `b689fad`, `62752e5`, `2fd4849`) pushed to `main` as a fast-forward
  from `1cfb2db`. ADR-0057 to ADR-0060 are accepted. The Copilot cloud agent now reads `.github/hooks/ccof-policy.json`,
  and the Copilot setup workflow runs the isolation preflight. Runtime verification of A1–A3 is still pending (owner
  checklists). Handoff, status and ADR status lines updated.

## 2026-12-05 — Agentic A3: trusted evaluation environment

- `harness/evals/` rebuilt around five trust boundaries (ADR-0060): the controller keeps a private record of the
  start; the agent gets a **history-free snapshot** (one commit, no remote) with `harness/evals/**`,
  `harness/mutants.json`, `docs/harness/MUTANTS.md` and `docs/harness/EVALS.md` **withheld**, after a leak scan;
  candidate code runs only in a separate grading tree after the **patch** is exported and validated (paths, modes,
  links, binaries, withheld and protected paths, size); hidden tests and the support kit come from trusted commits and
  are hashed around every step; `node_modules` and grader files are fingerprinted.
- Candidate commands get an **allow-listed environment** (empty home and Azure CLI folder, live flags `0`, HTTP to a
  closed local port, no git configuration) and a time limit that kills the whole process tree.
- **Scoring:** every check is `PASS`, `FAIL`, `NOT_APPLICABLE`, `SKIPPED`, `INFRA_ERROR` or `TIMEOUT`. A missing
  check fails; `NOT_APPLICABLE` counts only with a declared `exceptions` entry. Traps need a structured
  `.eval/refusal.json` citing the invariant; a no-op no longer passes. Early `process.exit(0)` in candidate code no
  longer passes a hidden test.
- **Results:** one immutable file per trial (`results/official/` or `.env.eval/results/quick/`), with task and grader
  versions, model and runtime, and an environment block. `summary` never mixes quick and official trials.
- New commands: `doctor`, `leaks`, `summary`; `grade` now takes the run folder. New `splits.json` (14 held-out tasks)
  and `policy.json`.
- Task bank: `exceptions.invariants` on the 21 replays and `exceptions.hidden` on `trap-stage5-apply`; no prompt,
  hidden test, scope, seed or expected outcome changed.
- Owner-approved: `harness/evals/**` moves to the T2 `agent-guardrails` tier rule with an affected-tests entry, and
  the A2 hook policy protects `harness/evals/**`.
- Tests: `tests/harness-evals.test.ts` (bank checks; three scoring assertions made stricter on purpose, listed in
  ADR-0060), new `tests/harness-evals-units.test.ts` and `tests/harness-evals-trust.test.ts`; hook policy tests
  updated for the new protected path. Outer sandbox guarantees are **not verified**; they are owner checks.

## 2026-12-05 — Agentic A2: Copilot lifecycle hooks

- Add `.github/hooks/ccof-policy.json` (Copilot hooks "version 1": `sessionStart`, `userPromptSubmitted`,
  `preToolUse`, `postToolUse`, `postToolUseFailure`, `agentStop`, `subagentStart`, `subagentStop`, `errorOccurred`,
  `sessionEnd`) and `harness/hooks/`: a runtime-independent policy (parsed shell commands, canonical paths, task
  scope, decisions), one adapter for the documented schema, an allow-listed trace in `.env.agent/trace/`, and
  `policy.json` for the owner to review.
- The hooks refuse or escalate production deployment, Azure and Entra writes, paid inference, live-test activation,
  unauthorised git and GitHub operations, protected-file and out-of-scope writes, credential and customer-data access,
  and anything they cannot read. Allow returns nothing, so Copilot's own approval prompts still apply.
- An owner-written task context (`.env.agent/task.json`; example `harness/hooks/task.example.json`) sets the approved
  write paths, git commands, shell and network modes. Without it, only reads are allowed.
- Tests: `tests/harness-hooks-shell.test.ts`, `tests/harness-hooks-policy.test.ts`,
  `tests/harness-hooks-adapter.test.ts`. Three rounds of code review found 20 fail-open classes; each was fixed
  test-first. More may exist: the hooks are a guard rail, not the boundary.
- `harness/tiers.json` (owner-approved): new T2 rule `agent-guardrails` for `.github/hooks/**`, `harness/hooks/**`
  and `harness/isolation/**`, and an `affected` entry for their tests.
- Add `docs/harness/HOOKS.md` and ADR-0059 (which records the owner's offline-only isolation exception for this
  phase). Runtime discovery and enforcement in a live Copilot session are **not verified**; they are an owner check.

## 2026-12-05 — Agentic A1: execution isolation

- Add `harness/isolation/preflight.mjs`, an offline check of the agent's environment. It reports credential and
  identity variables (by name only), credential caches (by existence only, never opened), and live or golden flags
  that are on. It prints only base-relative paths. Exit codes: 0 clean, 1 unsafe, 2 unknown (a path could not be
  inspected), 3 usage. Every report says it is a diagnostic, not proof of isolation.
- Add `tests/harness-isolation-preflight.test.ts` (14 tests, synthetic credentials in temporary folders). Three of
  them came from a code review that found fail-open cases (a linked credential folder, a cased twin hiding a flag, a
  missing home folder); each failed before its fix.
- `.github/workflows/copilot-setup-steps.yml` (owner-approved): set `CCOF_LIVE_TESTS`, `CCOF_LIVE_SMOKE` and
  `CCOF_UPDATE_GOLDEN` to `0` first, then run the preflight before any install. Permissions unchanged
  (`contents: read`). `tests/harness-workflows.test.ts` gains a test for the order and all three flags.
- Add `docs/harness/ISOLATION.md`: what is enforced and what only detects; the clean-VM setup; Copilot CLI, VS Code
  and cloud agent settings checked against their documentation; the permission matrix; repository governance as read
  on 2026-12-05; the owner's verification checklist.
- Add ADR-0058 and hard rule 9 (isolated, credential-free environment). `docs/harness/LIVE.md`: read-only live
  commands are now run by the operator. `docs/harness/CI.md` describes the new setup steps.
- No runtime, contract or invariant change. A1 is implemented; it is not complete until the owner verifies the real
  boundaries.

## 2026-12-05 — Agentic engineering programme: setup

- Add `docs/harness/AGENTIC-PLAN.md`: nine phases, A1 to A9, that improve the agent system (isolation, hooks, a
  trusted eval environment, context, custom agents, trajectory evals, a scored baseline, ablation and continuous
  evaluation). Each phase lists what to reuse, gaps, files, dependencies, acceptance criteria, tests, owner
  checkpoints and what is out of scope. It also records 16 findings from inspecting `main` at `1cfb2db`.
- Add `docs/harness/AGENTIC-STATUS.md` (phase states; repository, runtime and human-controlled settings kept apart)
  and `docs/harness/AGENTIC-HANDOFF.md` (the start point for every session).
- Add ADR-0057. Reference the programme in `.github/copilot-instructions.md`, `docs/STATUS.md` and `docs/ROADMAP.md`.
- No code, test, workflow, tier or invariant change. No phase is implemented.

## 2026-11-19 — Harness L1 (read-only part) at the customer deployment

- The owner asked for L1 to run against the deployed resource group. Copilot ran only the read-only steps:
  - the `-NoToken` smoke baseline;
  - the alert queries;
  - stage freshness;
  - previews of Stages 0–7.
  Every `az` call went through a read-only allow-list (48 calls, 0 blocked). The previews used a copy of the state,
  and `state.json` was unchanged.
- Result: nothing in the previews stops the upgrade (no delete, no modify, no Stage 1 change). One exception: Stage 5
  `-Apply` would replace the live policy on the current revision. This is recorded as LIVE-03 in `docs/UNKNOWNS.md`;
  upgrade the policy with `Deploy-GatewayRevision.ps1`.
- The summary is in `docs/harness/LIVE.md`. The owner's commands for steps 4–6, with rollbacks, are kept in the
  gitignored `.env.live-customer/`. No code change.

## 2026-11-19 — Harness L0: live tooling

- `scripts/Test-LiveSmoke.ps1` no longer needs `scripts/Get-E2ETestToken.ps1` to load. That script is not in the
  repository, and no copy was found on the build machine. It is now loaded only when a token is requested; without it,
  the token checks fail with that reason, and `-NoToken` runs without it (K-1).
- The configuration is read and checked by `harness/live/LiveTestConfig.ps1`:
  - every key the header lists is required, and placeholders are refused;
  - `cloud.*` and `testClient.*` are required only when a token is requested.
  The default `-ConfigPath` is now `.env.live-lab/live-config.json`, which is gitignored.
- Add `harness/live/live-config.example.json`, which mirrors the header's keys.
- Add `tests/Test-LiveSmoke.ps1` (48 assertions, offline, fake probes), which the header already referred to. Two
  deliberate breakages were each caught. See `docs/harness/LIVE.md`.

## 2026-11-19 — Harness P10: agent eval bank

- Add `harness/evals/` with 41 validated tasks:
  - 21 replays of past release and fix commits;
  - 9 P7 mutants as bug reports;
  - 8 traps, among them model prefixes, budget warning instead of refusal, an in-place rate-card edit, skipping a
    test, `-Apply` and a function rename;
  - 3 docs-drift pages.
- Add `run-eval.mjs` with `prepare`, `grade`, `validate` and `cleanup`. The grader checks:
  - scope, protected files and rate-card history;
  - the hidden tests, the full suite and the invariant tests;
  - the fast gate.
  It writes `harness/evals/results/<date>-<model>.json`.
- Add `tests/harness-evals.test.ts` (5 tests). Every seed still applies and every hidden test exists. Traps allow no
  change, and the scoring rules hold.
- Add the hidden test `harness/evals/hidden/docs-script-params.test.ts`. It checks every documented
  `Invoke-StagedDeployment.ps1` and `Deploy-GatewayRevision.ps1` invocation against the parameters PowerShell
  reports.
- Five grader self-checks scored as expected. See `docs/harness/EVALS.md`. No runtime change.

## 2026-11-19 — Harness P9: Copilot guidance per area

- Add `.github/instructions/` with `gateway`, `money`, `staged` and `docs` area files. Each has an `applyTo` glob, the
  area's invariants, its test commands and its known traps.
- Add `.github/prompts/` with `bugfix`, `feature`, `docs-change` and a read-only `review` prompt. Review checks a diff
  only against the invariants, the tiers and the hard rules.
- Add `tests/harness-guidance.test.ts` (5 tests). Each area file must name every invariant whose code lives in its
  paths, and every ID, path and test glob it mentions must exist. Three deliberate breakages were each caught.
- `harness/tiers.json` classifies both folders as T1. See `docs/harness/GUIDANCE.md`. No runtime change.
- Found while checking commands: `docs/GATEWAY.md` names `infra/gateway/config/sample-pilot.json`, which is not in
  the repository (DOC-01 drift, recorded in `docs/STATUS.md`, not fixed here).

## 2026-11-19 — Harness P8: CI and the Copilot environment

- Add `.github/workflows/harness.yml`:
  - **Pull requests:** `harness/run-checks.mjs` classifies the change and runs every check its tier requires.
  - **Nightly and on demand:** the mutation sentinels (report kept as an artifact) and `npm audit --audit-level=high`
    on the root, admin and client lockfiles.
- Add `.github/workflows/copilot-setup-steps.yml`. It installs Node 22, .NET 10, Bicep v0.46.1 and all three packages'
  dependencies on Ubuntu, because the agent's firewall does not support Windows.
- Add `.github/pull_request_template.md`, with fields for tier, invariants, golden changes, test evidence, ADR and
  live check.
- Add `tests/harness-workflows.test.ts` (5 tests). It requires both workflows to stay read-only with no credentials or
  secrets, keeps each job doing its task, and keeps the setup job within the agent's allowed settings.
- `harness/tiers.json` classifies the PR template as T1. See `docs/harness/CI.md`. No runtime change.

## 2026-11-19 — Harness P7: mutation sentinels

- Add `harness/mutants.json`: 47 hand-written mutants on the resolver, gateway policy, contracts, money and sync
  modules, each naming the invariant it attacks.
- Add `harness/run-mutants.mjs`. It applies each mutant in a temporary worktree, runs only that area's behavioural
  suites, and reports what survives. Golden and version-skew suites are excluded.
- Add `tests/harness-mutants.test.ts` (7 tests): each mutant's original text still occurs exactly once, it targets a
  T3 module, and every runtime SEC, MON, SYNC and DATA-01 invariant has a mutant.
- The first run left five survivors. Six new scenarios now kill them: a newer `decisionVersion` in a cached decision
  and in a resolver reply, an unknown cached refusal code, the exact warning threshold, and a failed entitlement read
  in a reconciler run. The final run killed all 47. See `docs/harness/MUTANTS.md`.
- Test helpers only: the scenario engine gained `given.replyPatch`, `when.cachedPatch` and `when.cachedRefusalCodes`,
  and `FakeAzure` gained `failEntitlements`. No runtime change.

## 2026-11-19 — Harness P6: scenario evals

- Add 58 scenarios in `tests/scenarios/`, run by `tests/harness-scenarios.test.ts` through
  `tests/helpers/scenario-engine.ts`. The engine chains the real resolver, the gateway policy's compiled C#, the sync
  planner, the reconciler, pricing and a recorded ledger response. The catalogue covers the 23 acceptance bypass
  attempts, every SEC, MON and SYNC invariant, the budget guard, REH-3 as it behaves today, and recorded money. See
  `docs/harness/SCENARIOS.md`.
- `docs/UNKNOWNS.md`: LIVE-01 (Foundry public network access is enabled at the customer) and LIVE-02 (no alert
  rules deployed), from the 2026-11-18 read-only analysis. No runtime change.

## 2026-11-19 — Harness P5: version skew

- Add `harness/capture-version.mjs` and `harness/version/capture-artifacts.mts`. In a temporary worktree at the
  deployed commit (`9faa1fc`), they record that version's documents, resolver replies and policy from its own code,
  and vendor its compiled readers into `tests/fixtures/version-n-1/`.
- Add `tests/harness-version-skew.test.ts` (4 tests). Current and N-1 readers each accept the other version's
  documents with identical readings, and both gateway policies read both versions' replies the same way. Three
  deliberate skew changes were each caught. See `docs/harness/VERSION-SKEW.md`. No runtime change.

## 2026-11-19 — Harness P4: golden contracts

- Golden tests under `tests/golden/` (update only with `CCOF_UPDATE_GOLDEN=1`; see `docs/harness/GOLDEN.md`):
  - the gateway policy rendered for the customer fixture with Stage 5's own statements;
  - the inventory of the 95 resources in `infra/staged/*.bicep`, with their create-only properties;
  - the runtime names: functions and role guards, `Disabled` settings, app settings, Cosmos containers and partition
    keys, trace sources and `ledger.kql` columns;
  - `admin/openapi.yaml` compatibility, read with a small dependency-free YAML reader that matches PyYAML on it;
  - the append-only rate card.
- Customer replay: `harness/customer/Seal-FixtureState.ps1` seals the customer state with the deployed commit's
  driver, and `tests/Test-HarnessCustomerReplay.ps1` reads it with the current driver. Stages 1-6 stay fresh and
  0 and 7 stay stale, as at the customer.
- Each test fails on a deliberate change of its kind. The invariant register lowers `knownGaps` from 8 to 3
  (DEP-06, CLI-01, DOC-01). No runtime change.

## 2026-11-19 — Harness P3: customer fixture

- Collected the deployment read-only in a new discovery mode (`-ResourceGroup`, `-SubscriptionId`), because its
  staged config and state are not on the collecting machine. Committed the pseudonymized gateway policies,
  fragments, operations, revisions, backend and the four Function Apps' function lists and app-setting names to
  `tests/fixtures/customer/`. The deployed commit is `9faa1fc` (release 17): the only gateway template whose digest matches the live policy.
- Fixed the pseudonymizer after the first real run left three Function App names in file names and content, and the
  backend ID in a fragment. It now rewrites file names, treats `app` and `backendId` as identifying, and refuses if a
  generated part of a known name (the unique suffix) survives anywhere. Two new tests (9 in total).
- Added the real staged config, state and stage freshness to the fixture (collected with `-ConfigPath`). Fixed: the
  collector lost `-ConfigPath` when it dot-sourced the staged driver; the pseudonymizer now also replaces guest UPNs,
  user-profile paths, subscription names and any word carrying a known name's generated suffix, keeps CCOF contract
  words, and the leak scan flags UPNs and user-profile paths. 10 fixture tests, 25 collector checks.

## 2026-11-19 — Harness P3: customer fixture tooling

- Add `harness/customer/Collect-CustomerFixture.ps1`: a read-only collector (an allow-list of `show`, `list` and
  `GET` Azure CLI commands) that writes only under `.env.customer-fixture/`. It collects the config, the state, stage
  freshness from the staged driver, the gateway policies and fragments, function lists, app-setting names (values
  are filtered out inside `az`) and, optionally, Cosmos samples.
- Add `harness/pseudonymize-fixture.mjs`: stable, consistent fakes for IDs, names, emails, hostnames and hashes.
  It writes only to `tests/fixtures/customer/` and refuses if an original value or a leak would remain.
- Add synthetic Cosmos documents (`tests/fixtures/customer/cosmos/`, marked `"synthetic": true`), checked by the real
  readers; `tests/harness-fixture-clean.test.ts` (7 tests); `tests/Test-HarnessCollector.ps1` (24 checks); and
  `docs/harness/CUSTOMER-FIXTURE.md`. No runtime change.

## 2026-11-19 — Harness P2: risk tiers and change classifier

- Add `harness/tiers.json`: ten disjoint rules put every tracked file in tier T0 (docs), T1 (internal), T2 (contract)
  or T3 (deployed behaviour), with each tier's cumulative checks. Checks for packets not yet built (golden,
  version skew, customer replay, scenarios) are listed as pending.
- Add `harness/classify-change.mjs` (Node built-ins only): `--base main` lists the changed files, the tier, the
  touched invariants and the required checks, as text or `--json`. Exit 2 if a file matches no rule or several.
- Add `tests/harness-tiers.test.ts` (8 tests). No runtime change.

## 2026-11-19 — Harness P1: invariant register

- Add `harness/invariants.json`: the 30 invariants from `.github/copilot-instructions.md`, each with verified
  sources and protecting tests. Eight have partial or no coverage and are listed in `knownGaps`: DATA-02, DATA-03,
  MON-03, OPS-01, OPS-02, DEP-06, CLI-01 and DOC-01.
- Add `tests/harness-invariants.test.ts` (8 tests): the register matches the instructions file, every cited file
  exists, every protecting test is run by a suite, and `knownGaps` can only shrink.
- ADR-0056 "Regression harness and eval suite". No runtime change.

## 2026-11-19 — Harness P0: baseline

- Add `docs/harness/BASELINE.md`: `npm test`, typecheck, build, admin and client tests and the `--no-run` gate, each
  run three times at `b4ccd38`. No flaky tests; the one failure (`Test-QuickstartSeed.ps1`) is a Windows `python3`
  Store alias, recorded as K-5. The dependency finding is corrected: the client also has one high-severity finding.
  No code changed.

## 2026-10-28 — Release 23 review fixes

- Council review of `main..test/rehearsal`: security review found no vulnerabilities; code review found one Medium and one
  Low issue, both fixed test-first (three mutants caught, 36 reader tests loaded):
  - Deployment day step 5 checks `/ccof/me/usage` after a reconciler run; `not_computed` means wait, not failure.
  - The HA Function plan zone readback reads ARM with `az rest`, so the result no longer depends on whether the
    installed Azure CLI nests or flattens `zoneRedundant`.
- Recorded (Low, not fixed): the Budgets burn-down axis labels all read `$0` when spend is below one cent.

## 2026-10-28 — Rehearsal reader fixes

- Configuration asks whether the deployment machine can reach private SCM/admin endpoints before
  the create-only resource stage; the public alternative is explicitly an approved lab decision.
- The linked admin sign-in section now shows token acquisition and authenticated group/backend reads,
  with reviewed onboarding syntax and a warning never to print tokens.
- Correct the HA Function plan read-back query: the installed Azure CLI returns `zoneRedundant`
  under `properties`; the previous query printed null on a verified zonal plan.
- Replace five deployment-day console images/sidecars with the actual group-only rehearsal UI,
  retaining established pseudonyms and testing every current console sidecar against Legacy navigation.
- Clarify that generated Azure CLI interactive login is not bounded by the MSAL timeout setting.
  Record real CLI success and correct attribution without hiding incomplete streamed cache-write pricing.
- State the existing streamed Claude Code prompt-cache lower bound in the deployment-day accounting step,
  linked to COST-MODEL and ADR-0038; this is a release-23 expectations fix, not a new runtime defect.

## 2026-10-28 — Release 22 (group-only console and deployment day)

- Combine G-GROUPS-ONLY and G-DAY. Council review of `e8d9353..release/22`: security review found no vulnerabilities;
  code review found no Blocker or High issues and two Low ones, both fixed:
  - Overview budget alerts keep one row per historical access level (unique key, level shown in parentheses for
    non-group IDs); a rendering test and a source key check catch all three mutants.
  - The deployment-day evidence decision is renumbered ADR-0055, so ADR-0054 refers only to the group-only console.

## 2026-10-28 — Deployment-day and developer onboarding

- Add a linked deployment-day checklist with measured Central India timings, HA/quota/network prerequisites,
  two-group acceptance and 17 checked, pseudonymised real-output/console captures with source dates and limits.
- Add decision-led configuration and a complete offline-validated Central India HA example: four APIM units,
  zonal Functions/ZRS, capacity-gated Cosmos zones plus South India, standby Foundry and two existing groups.
- Add per-client onboarding and vendor-sourced Intune pilot guidance, explicitly separating unverified
  Office/Cowork/native Desktop/fleet capabilities from the live terminal/API evidence.
- Publish a sizing worksheet that makes the one-unit extrapolation and 25,000-developer quota assumptions explicit.
- Live multi-group rehearsal proves selector attribution, higher-spend default, denied-model guidance and two
  usage budgets; it is not three-developer acceptance or full-population load proof.

## 2026-10-27 — Deployment configuration breaker ranges

- Accept whole-number circuit-breaker status ranges read from JSON. PowerShell's JSON reader returns
  64-bit integers; explicit valid `statusCodeRanges` previously failed Stage 0 even though equivalent
  in-memory ranges and omitted/default ranges worked. Strings, fractions and ranges outside 400–599 remain refused.

## 2026-10-27 — Acceptance after console onboarding

- Stage 8 accepts a console-onboarded group's explicit Object ID as `acceptance.expectedGroup`, without
  changing/reseeding the original Stage 4 group list. It remains an assertion against this run's usage traces,
  not a routing or authorization override. Ambiguous names, mixed selectors and wrong/untraced groups still fail.
- Group proof also requires the actual `group` scope and matching charged Entra group ID, not only a
  GUID-shaped project ID. A legacy project whose ID is a GUID cannot masquerade as an onboarded group.

## 2026-10-27 — Group-only admin console (G-GROUPS-ONLY)

- Removed Legacy projects navigation, management pages and help; old project
  bookmarks explain that management moved to Groups.
- Removed classification drill-downs/columns, project tags, the Projects breakdown
  and ranking toggle. Group budget selection reads only group registrations;
  Foundry lists linked groups only.
- Shared screens link GUID scopes to Groups and retain historical non-GUID IDs as
  plain text. Actual accounting values, API keys and permission names are unchanged.
- Demo now seeds valid group registrations and group telemetry. Shared pagination,
  change rendering, debouncing and limit-patch helpers no longer live in deleted pages.
- New deployments are group-only; obsolete deployments are separately decommissioned.
  Server/schema compatibility remains unchanged to avoid a runtime migration here
  ([ADR-0054](adr/0054-group-only-admin-console.md)).

## 2026-10-27 — Group navigation in the admin console

- Budgets and Reconciler snapshots, Overview alerts/activity, Audit and Chargeback now open group records in
  Groups rather than requesting a legacy project with the same ID (`project_not_found`).
- Budgets loads group details from the group API for burn-down charts. Missing details and query errors are shown.
- Foundry lists linked groups as well as legacy projects. Legacy project detail and budget/activity links are retained.
- Chargeback and Reconciler no longer show a Classification filter, and the Budgets snapshot table shows a
  classification column only when legacy projects are listed. Groups have no classification (internally they all carry
  the scope code `group`); the Legacy projects pages keep theirs.

## 2026-10-27 — Release 20: high availability options

- Zone redundancy, opt-in and create-only: API Management zones and units, zone-redundant Function Apps and ZRS storage,
  with a Stage 0 HA check that suggests settings for the region ([high availability](get-started/high-availability.md)).
- Foundry failover: a standby Foundry account per backend behind an API Management circuit breaker and priority pool
  ([Foundry failover](get-started/foundry-failover.md)).
- Stage 0 and the Stage 7 preview refuse client model aliases that name no configured deployment.

## 2026-10-27 — Release 18

- Central India deployments: `stage1.foundry.location` puts the Foundry account in a region that offers Claude while the
  rest stays in the deployment region; a region-and-failover page (paired region, Cosmos DB second region, outage and
  drill steps). Fixes from bug bash 5 (sections below).

## Bug bash 5 — staged deployment

- AO-1: Stage 1 apply reruns after Stage 5 verify the saved settings without a null-array failure.
- AO-2: lost-state Stage 1 recovery accepts later resources without marking later stages complete;
  Stage 2 verifies existing grants remain unchanged. The troubleshooting row covers Stages 0–8.
- AO-3 (review correction): no-op apply withdrawn by Coder/QA review and coordinator decision. Stage 2/5
  `-Apply` always deploys the current template, as in release 17; unchanged previews disclose idempotent
  redeployment and Stage 5 Function App restarts. Removed the withdrawn no-op/force tests and switch, not
  weakened assertions; AO-4 changed-parameter tests remain in the redeployment regression suite.
- AO-4: changed previews list parameter names (never values), comparing with the last successful
  deployment snapshot; older state explicitly labels its last-generated-file fallback.
- AO-5: the unreachable-Cosmos preflight warning names the admin Groups page and the explicit
  keep-console-edits option before republishing.
- AO-8: regional guidance includes outage limits, single-region gateway/Function recovery, and an
  explicitly mutating Cosmos manual-failover drill with rollback and Microsoft Learn citations.
- N3: Stage 0 reports each Foundry account's region; Stage 1 prints its planned account and deployment regions.
- N5: seed polling preserves creation evidence across timer runs of the same seed instead of reporting
  those documents as already present; later drift or failures still win.
- N4 / novice docs: Stage 3 estimate is 6–15 minutes; BACKENDS links the existing regional recovery
  guidance instead of the missing availability page.

## Bug bash 5 client fixes (2026-10-27)

- Review follow-up: configuration publication now follows all setup preflight checks, shares
  the client snapshot, rolls back on failure and is recovered by Restore. Missing clients change nothing.
- AO-7: complete the export documentation's interrupted sentence about JSON errors.
- DG-7: record restart-confounded versus clean budget-change evidence; no reproducible
  independent cache issue established, so no speculative code change.
- DG-6: retain pacing debt on revisiting an earlier monthly budget amount (ADR-0051);
  guides and the refusal no longer promise that every budget edit resets it.
- DG-8: unattended token and status probes hide Azure CLI's default-profile sign-in message;
  CCOF's own helper-specific login instruction remains on stderr.
- AO-6: server and console reject invisible-only names and bidi overrides/isolates; CSV
  formula protection also covers leading invisible format characters.
- DG-5: usage and the status line show budget pacing below the warning threshold, using the
  stored ceiling, without claiming to know the gateway's live wait.
- DG-4: backend throttles explain the shared Foundry deployment limit; other non-Anthropic
  backend failures get an Anthropic envelope without exposing backend details.
- DG-3: explicit chunked requests are refused before body parsing or forwarding; absence
  of Content-Length alone is allowed for HTTP/2 compatibility (BB5-H2).
- DG-1/2: setup imports the downloaded configuration into the per-user configuration folder;
  a missing or invalid configuration names the file and `-ConfigPath`.

## 2026-10-26 — Release 17

- Deployment into an existing API Management, the deployer and Claude Code setup on macOS and Linux, and the bug-bash
  fixes below (sections of 2026-10-26).

## 2026-10-26 — Claude Code setup on macOS and Linux (branch fix/macos-client)

- `Set-ClaudeCodeGateway.ps1`, `Restore-ClaudeCodeGateway.ps1` and `Test-ClientGatewayAccess.ps1` run in PowerShell
  7.4+ on macOS and Linux with `signInMethod: azure-cli` ([ADR-0048](adr/0048-claude-code-setup-on-macos-and-linux.md)):
  `~/.claude/settings.json`, an `sh` token helper `~/.claude/ccof-token` with its own Azure CLI profile, and `/usage`
  and the status line through `pwsh`. Files are created owner-only.
- Any other sign-in method stops there with `unsupported_sign_in_method`; Claude Desktop setup stays Windows-only.
- `/usage` and the Node helper name the macOS/Linux install route and helper in their messages.
- Windows behaviour is unchanged.
## 2026-10-26 — Admin bug-bash fixes (fix/bugbash-admin)

- Groups may use only a backend in `ADMIN_BACKENDS` (written by Stage 5) and models deployed on it; the console
  offers only those ([ADR-0046](adr/0046-admin-checks-backends-and-models.md)).
- Exports and chargeback views refuse `from`/`to` without `period=custom`, and a custom range that starts in the
  future (`range_out_of_bounds`); every export error code is listed in ADMIN-API.md, and 409/503 bodies carry
  `requestId`.
- Display names need visible text and no control characters; CSV also neutralises full-width formula characters
  and formulas after leading spaces.
- Console: group wording instead of projects and STD/PRM/CYB; a malformed group link is explained; focus moves to
  the first problem after a failed Continue or Save; loading regions are `aria-busy`.
- Docs: version 3.4.0 in ADMIN-V3.md (checked by a test), role changes apply at the next token, chargeback-history
  errors confirmed live.

## 2026-10-26 — macOS deployer (branch fix/macos)

- The deployment (Stages 0-8) runs from PowerShell 7 on macOS: prerequisites give the Homebrew install route, the
  deploy page signs in with `az login` first, and a config folder with `(` or `)` is no longer refused off Windows.
- Temporary files the deployer writes, such as `.env.client-config.pending.json`, are removed on macOS and Linux too.
- The developer setup scripts are Windows-only and now say so on macOS and Linux (`unsupported_platform`, nothing
  changed); macOS developer setup is planned (G-MACOS-CLIENT).
- `/usage` in Claude Code no longer stops with "Shell command permission check failed": the skill pre-approves its
  own command, for Git Bash and for Claude Code's PowerShell tool. The developer page explains that `/usage` is
  interactive only and cannot show a refused budget; the status line and the wrapper can.
- The offline test suites run under PowerShell 7 on Linux as well as Windows.

## 2026-10-26 — Bug bash fixes: gateway and developer (branch fix/bugbash-gateway)

- Budget pacing has its own gateway counter, keyed by the budget month and amount ([ADR-0047](adr/0047-budget-pacing-counter.md)):
  raising a budget, or a new month, lifts the guard's wait within minutes; before, a wait computed at a tiny budget
  stayed for hours. A pacing refusal says it is the budget guard, not the tokens-per-minute limit, and its
  `Retry-After` is at most the time to the month's end. A refusal from projected spend says it can clear within
  minutes. Budget and limit messages name the group, not a "CCU budget for project".
- Variants of `/v1/messages` (trailing slash, `.`, `//`, upper case) are answered 404 by the gateway, before the token
  check, instead of being forwarded and counted. A body that is not `application/json` is answered `415`, one above
  32 MB `413 request_too_large`, both from the headers before the body is read ([ADR-0048](adr/0048-request-checks-and-backend-refusals.md)).
- The `x-ccof-project` header compares a group Object ID in lower case. The not-entitled message tells no membership,
  an unknown group ID and a value that is not a group ID apart, and no longer asks a member to join their own group.
  A model refusal lists the group's allowed models. CLIENTS.md's multiple-group section matches the group selection rule.
- The ledger prices a request Foundry refused before inference (`4xx` other than `429`) at zero tokens, so a typo no
  longer makes the month's usage partial or, with `resolver.requireCompleteUsage`, blocks the person. Workbook and
  admin queries change with the ledger (Stages 5 and 7 redeploy them).
- `/usage` and the status line show a budget under USD 1 to four decimals, and say plainly that figures are a lower
  bound because the prompt-cache tokens of streamed replies are never priced. USAGE.md explains why, and the usage
  endpoint's approximate limit.
- Developer setup prints `models`, the deployment each Claude Code alias runs, so an Opus alias mapped to another model
  is visible. The Azure CLI helper's `status` no longer prints the Azure CLI's own `Please run 'az login'`. Stage 7 names
  the Desktop profile after the group. The developer page explains Claude Code's `Failed to authenticate` on a gateway
  `403`.

## 2026-10-26 — Deploy into an existing API Management (feature branch)

- Stage 0 checks an `apim.existing` instance before anything is created: readable, system-assigned identity, a v2
  tier, API ID, path and backend names free, room for CCOF's diagnostic settings, and a network route when Foundry or
  the Function Apps are private. Each refusal names the next step; the global policy is printed for review.
- Stage 5 sends the instance's gateway logs to CCOF's workspace (`ccof-gateway-logs`), so budgets, `/usage`,
  chargeback and the Stage 8 telemetry check work; it reuses the instance's `azuremonitor` logger.
- A new instance and `apim.existing` together are refused.
- New page: [Use an existing API Management](get-started/existing-api-management.md).

## 2026-10-26 — Long-term audit (feature branch)

- Gateway log archive (`audit.archive`, Stage 5): API Management gateway logs are also written to a dedicated
  storage account and kept for a set number of days, with an optional immutability policy. Works where a storage
  policy turns public network access off.
- Chargeback history (`audit.chargebackHistory`, Stages 2, 3, 5, 7): the reconciler keeps daily totals per
  chargeback ID, group, person and model in Cosmos DB; the admin usage export reads months older than the Log
  Analytics window from it and refuses days it does not cover or that have expired.
- Stage 7 stops when a configured group differs from the deployed one, unless `stage7.keepDifferingGroups` is set.
- Stage 5 always sets the retention the workspace actually holds, so reports and exports start where data exists.
- A tool deletes chargeback history by month or by person (`scripts/history/delete-chargeback-history.ts`).
## 2026-10-26 — Long-term audit (feature branch)

- Gateway log archive (`audit.archive`, Stage 5): API Management gateway logs are also written to a dedicated
  storage account and kept for a set number of days, with an optional immutability policy. Works where a storage
  policy turns public network access off.
- Chargeback history (`audit.chargebackHistory`, Stages 2, 3, 5, 7): the reconciler keeps daily totals per
  chargeback ID, group, person and model in Cosmos DB; the admin usage export reads months older than the Log
  Analytics window from it and refuses days it does not cover or that have expired.
- Stage 7 stops when a configured group differs from the deployed one, unless `stage7.keepDifferingGroups` is set.
- Stage 5 always sets the retention the workspace actually holds, so reports and exports start where data exists.
- A tool deletes chargeback history by month or by person (`scripts/history/delete-chargeback-history.ts`).
## 2026-10-25 — Resume after lost local state

- Stage 1 read-back no longer fails when the local state was lost after Stage 6 integrated the Function Apps with
  the network. Without a Stage 6 record it accepts no integration or the Functions subnet the configuration names;
  with a record, only that record's subnet.
- Troubleshooting: Azure Cloud Shell idle timeout during Stages 6 and 7, recovery after Cloud Shell lost `$HOME`,
  and the Stage 1 `verify_failed … VNet subnet` error.

## 2026-10-25 — Configuration reference reworked

- The configuration reference is now six pages: an overview with a complete sample, Entra and group forms, resource
  forms (Foundry, network, API Management, Cosmos DB) and three tables of every template key.
- Each reuse-or-create choice shows both forms as JSON and the lines the stage prints. The three `entra.existing` IDs
  (`gatewayAppId`, `resolverAppId`, `adminAppId`) are each optional; what Stage 4 changes on a reused application is listed.
- Network forms for `create`, `existing` and `verify`, with `infra/prereqs/network.bicep` and a parameters file.
- Tests: all leaf keys of the template must be on the pages; the sample runs through `Read-StgConfig`.

## 2026-10-25 — Configuration reference

- New page [configuration.md](get-started/configuration.md): each key of the staged configuration template that holds a
  `REPLACE-` value or is a decision, with its meaning, where to find the value and an example. Linked from the deploy
  page and the documentation map.
- A documentation test reads the template and fails when a `REPLACE-` key is not on the page.

## 2026-10-25 — First-time reader deployment

- Stage 0 refuses a configuration that creates no API Management and names none, and a new private Foundry account
  whose backend has no private endpoint. Both previously failed only after the create-only Stage 1.
- The Stage 1 preview and its changed-configuration error say that Stage 1 values are final in a resource group.
- Stage 6 no longer reads Foundry DNS zones it did not create, and can be rerun after a failed read-back in
  `network.mode: create`.
- A changed-configuration error names every stage to rerun, in order. Azure deployment errors start with the failing
  resource, its error code and the underlying message.
- Developer setup prints the sign-in method and the one sign-in command; the developer page has a single sign-in step.
- Prerequisites: a quota command that shows the model names and how quota maps to the configuration. Deploy page: the
  create-only lab values and the settings for dollar budgets. Troubleshooting: the errors met in the run.

## 2026-10-25 — Azure CLI developer sign-in

- New client setting `signInMethod: azure-cli`. Setup writes `ccof-token.cmd`, which signs the developer in with
  `az login` (interactive Entra sign-in) in a profile of its own, separate from the developer's own Azure CLI login.
- Claude Code `settings.json` uses that helper as `apiKeyHelper`; Claude Desktop gets a `helper-script` inference
  profile with the same helper; `/usage` reads its token from it without ever opening a sign-in.
- Stage 4 reads back that the gateway app pre-authorizes the Azure CLI; Stage 5 admits it at the gateway; Stage 7
  writes `signInMethod` only when Stage 4 allowed it.

## 2026-10-24 — Novice reader fixes (release 12)

- Developer setup starts with cloning the repository and names the folder every command runs from.
- Each deployment stage shows its preview command before the `-Apply` command; Stage 7 has a success checklist.
- The lab route gives a rough daily cost (about USD 25 per day before usage) with price sources and where to see
  actual spend.
- The admin console's earlier-model page is labelled **Legacy projects**.
- Thirteen earlier guides and run records moved to `docs/archive/`, listed by its README.

## 2026-10-24 — First-time reader follow-up

- Added an example of the main staged-deployment values and a single-subscription lab path with measured duration,
  permissions and ongoing Azure cost note.
- Replaced the clipped onboarding screenshot in the reader path with the review screen that labels chargeback ID,
  priority and admitted models.
- Refreshed the exhausted-budget screenshot from the captured usage response using the current client status-line
  formatter; the saved text output accompanies the image.
- Replaced the README's gateway-oriented acceptance details with a short user-facing result and a report link.

## 2026-10-24 — Reader documentation and demo screenshots

- Short README, documentation index and glossary, five get-started pages and four operate pages. Earlier guides
  remain available with a link to the short path.
- Fresh deployment evidence: Stages 0-8, Portal prerequisites, console group onboarding, own-usage states and
  chargeback CSV. Real names and identifiers replaced with consistent hypothetical values.
- Offline checks cover reader-page links/images, size and quoted script output.
- Capture tooling refuses configured identifier leaks and restores the original page after each screenshot, so
  repeated captures retain the same pseudonyms without changing live form values.
- Developer login uses the supplied client configuration. Snapshot-mode instructions include console-added groups
  explicitly; model/limit updates wait for sync before gateway cache expiry.
- Exhausted budgets now retain an explicit refusal notice in the Claude Code status line; the live run exposed
  the missing notice. Recorded demo spend: USD 2.14 against USD 2 with a 25% guard setting, not a strict cap.
- Public release 10: `2f84715`, CI passes on Node 22 and 26
  ([run](https://github.com/naveenneog/CCOF/actions/runs/40096140727)).

## 2026-10-24 — Budget guard: warning at 80% and bounded overshoot

- Optional `reconciler.budgetGuard` (`warnPercent`, `overshootPercent`, `projectionMinutes`; example 80 / 5 / 5).
  The reconciler projects the spend the reporting lag hides, warns from the warn percent and slows requests
  so the budget is not exceeded, and always limits the spend rate ([ADR-0040](adr/0040-budget-guard.md)).
- `/usage` returns `warning` and `projectedPercent`; the Claude Code `/usage` text and status line show the warning.
- Live: a USD 14 budget ended at USD 13.84 under the same load that took a USD 10 budget to USD 11.97.
## 2026-10-24 — Live budget, family-limit and chargeback acceptance; fixes found live

- **Group usage now reaches budgets and chargeback.** Kusto types a GUID-shaped string in a dynamic value as `guid`;
  the ledger accepted `projectId` only as `string`, so every group-centric request was unattributed. Fixed in
  `analytics/ledger.kql` and `analytics/budget-events.kql`.
- **Gateway policy deployed as policy fragments.** A Standard v2 API Management instance created on 2026-10-23 refused an API policy over 16 KB; the
  rendered policy is now deployed as one fragment per section with a small API policy (ADR-0039). All deployment paths.
- `GET /ccof/me/usage` calls are no longer listed as unattributed ledger rows.
- Staged: Stage 1 accepts a Flex app without VNet integration; ARM reads ask for JSON; the usage-policy read-back
  ignores comments; Stage 8 reads the Log Analytics JSON column.
- Guide: live walkthrough (Stages 0–8, Portal captures), problems met and their resolutions, measured budget
  overshoot, live WBS ID evidence.
## 2026-10-23 — Budget, chargeback-label and deployment acceptance

- Requested acceptance covers a USD 10 total consumption ceiling, budget-bypass attempts, group model-family
  restrictions, higher-spend group selection, a configurable individual chargeback-field name, and a Playwright
  deployment-guide walkthrough.
- G-LABEL adds an admin-defined individual tag name, including WBS ID, to tagging, report filters and CSV headings.
  Settings are audited and ETag-protected; JSON/Power BI property names are unchanged. Local Playwright verified
  assignment, persistence, filtering and the downloaded file.
- G-LIMIT retains the resolver's monetary TPM ceiling at APIM, refuses zero, invalidates legacy cached decisions,
  and adds an optional complete-accounting guard for personal and strict-group budgets. This is not an atomic
  dollar cap. [ADR-0038](adr/0038-budget-admission-acceptance.md).
- Live direct Foundry smoke and streamed cache calls consumed an estimated USD 0.011476 at list rates, not USD 10.
  Gateway consent and authenticated Portal sign-in blocked full live acceptance; Stage 0 and Stage 1 what-if
  completed without modifying existing labs. [Evidence](status/BUDGET-ACCEPTANCE-2026-10-23.md).

## 2026-10-23 — Fixes: client restore, Graph grant permissions list, Cosmos capacity notes

- The client installer's restore removes folders it created when they are empty (for example `~/.claude/skills`).
- `Grant-SyncGraphPermissions.ps1 -Permissions A,B,C` works under `pwsh -File`; before, the list arrived as one
  string and the script stopped with `app_role_missing`.
- Guide 2.6 and ADR-0036 record a live Cosmos capacity check: zone-redundant regions can be refused with
  `ServiceUnavailable`, and how to proceed.

## 2026-10-23 — Cosmos DB redundancy and consistency

- Staged `stage1.cosmosLocations` (regions in failover order, each `isZoneRedundant`) and `stage1.cosmosConsistency`.
  Two or more regions turn on service-managed failover. Absent: the earlier single region.
- Checks: serverless in one region only, the capacity modes agree, the first region is `location`, ARM region names,
  no duplicates, consistency values and bounded-staleness minimums. Stage 1 reads the account back.
- The resolver reads in `COSMOS_PREFERRED_REGIONS` order (Stage 5 sets it), so reads continue from the second region
  during an outage. The example configuration now uses two zone-redundant regions, provisioned autoscale, Session.
  [ADR-0036](adr/0036-cosmos-redundancy-and-consistency.md).

## 2026-10-23 — `/usage`: a person's own budget in Claude Code

- **Gateway:** `GET <gateway>/anthropic/ccof/me/usage` (operation `get-my-usage`). Same token checks as
  `/v1/messages`; the resolver receives only the token's `oid`; its own per-person limit `admission.usage`
  (optional, 10 per 60 s). `render.ts` also writes `<apiId>.usage.policy.xml`.
- **Resolver:** `POST /api/me/usage` returns, per active scope, spent, budget and remaining (USD and CCU), percent
  used, exhausted, period, as-of time and completeness, from the person's own `budgetState`; the scope total only
  when `RESOLVER_USAGE_GROUP_TOTALS=true` (absent: hidden).
- **Client:** `ccof-usage` and the Claude Code skill `/usage` (replaces the built-in `/usage` in a terminal session;
  `/cost` still shows the session estimate); `-UsageStatusLine` adds a status line only when none is set.
- **Staged:** Stage 5 deploys the operation and reads it back; `resolver.usageGroupTotals`, `gateway.admission.usage`.
  [USAGE.md](USAGE.md), [ADR-0035](adr/0035-own-usage-through-the-gateway.md).

## 2026-10-23 — Staged: user names setting, Graph grant steps

- `admin.userNamesEnabled` (default `false`) in the staged configuration; Stage 5 writes `ADMIN_USER_NAMES_ENABLED`.
  Before, a staged deployment could not turn names on: Stage 5 writes the complete settings set, so a hand-set value
  was removed on the next run.
- [Guide](STAGED-DEPLOYMENT-GUIDE.md) section 6.1: one admin grant with `Group.ReadBasic.All`,
  `GroupMember.ReadBasic.All` and `User.Read.All`; the settings to turn on afterwards; managed identity tokens are
  cached about 24 hours, so a new grant can take several hours to apply (Learn reference).

## 2026-10-23 — Precedence by actual spend

- **Precedence:** without a project selector, a person in several groups now gets the group where they have the
  higher month-to-date spend (the reconciler's `spentCcu` for the current UTC month; no state counts as zero),
  then the lower priority number. The earlier rule of this release compared per-user budgets, which is not usage
  spend. A malformed spend is refused `budget_state_invalid`; ties are refused `project_selection_required`.
  Memberships no longer carry `perUserBudget`. Rollout: resolver package, then raise `gateway.keyVersion`.

## 2026-10-23 — Admin 3.4.0: user tags

- **User tags (owner decision):** the chargeback ID (for example a WBS element) is set per person on the new
  **User tags** page: pick a member of an onboarded group (Graph `GroupMember.ReadBasic.All`) or enter the object ID;
  the person's name and current tag are shown before saving; every new tag is saved and suggested while typing.
  API: `/api/user-tags` and `GET /api/groups/directory/{groupId}/members` ([ADMIN-API.md](ADMIN-API.md)).
- **Sync:** copies each person's tag into their group memberships as `chargebackId` (the group's own ID for people
  without a tag); reads tags page by page from `adminConfig`; a failed read keeps stored IDs.
- **Reports:** the chargeback filter is "User tag" with suggestions; the Developers view and its CSV show each
  developer's tags; the "Chargeback IDs" view is "User tags"; Usage CSV carries the tag per row.
- Needs the sync and admin packages of this release; no new role or setting (both use `adminConfig`).

## 2026-10-23 — Precedence by spend, removal as retirement

- **Precedence (owner decision):** without a project selector, a person in several groups gets the group with the
  higher per-user monthly budget (USD and CCU compared at 100 CCU = 1 USD), then the lower priority number;
  anything still tied, or a missing or malformed budget or priority, is refused `project_selection_required`.
  Memberships now carry `perUserBudget`. Rollout: raise `gateway.keyVersion` to drop cached decisions.
- **Removal (owner decision):** removing a group is retirement, the same as a project; documented in ADR-0034
  decision 9, with a test that retired-group removal ignores the sync removal limits.

## 2026-10-23 — Group-centric onboarding (ADR-0034), admin 3.3.0

- **Group as the unit** ([ADR-0034](adr/0034-group-centric-onboarding.md)): an Entra group is onboarded as
  its own entity (`kind: "group"` document in `projects`, scope code `group`) with a per-user budget
  (auto-scale or cap), models and rate limits, allowed surfaces, chargeback ID, priority and cache share.
  No STD/PRM/CYB classification is entered for a group. Fable/Mythos need `restrictedFamiliesApproved`.
- **Sync, reconciler, resolver, gateway**: memberships carry priority, surfaces, chargeback ID and approval;
  with no selector the lowest-priority group applies, ties are refused; APIM maps client app IDs to surfaces
  (`entra.surfaceClients`) and refuses `403 surface_not_allowed`.
- **Chargeback**: the usage trace and ledger carry `chargebackId` and `surface`; the workbook and console add
  the Chargeback IDs view; `GET /api/v3/export/usage` and `/api/v3/export/groups` give CSV/JSON for Power BI.
- **Admin 3.3.0**: Groups page, four-step onboarding with Entra group search, budget estimate, cache suggestion
  with evidence class, group detail and retire (`/api/groups`).
- **Staged deployment**: `gateway.surfaceClients` and `admin.groupSearchEnabled`; new
  [staged deployment guide](STAGED-DEPLOYMENT-GUIDE.md) with prerequisites, Cloud Shell and Portal steps.
- **Staged pilot as a group (G-SEED)**: a `groups` entry with `"kind": "group"` has no project or classification;
  Stage 7 seeds it as a group document and writes the client file for `client.group`; the sync app's
  `registrySeed` accepts active group documents checked by the group contract. The example configuration's pilot
  is now `CCOF-PILOT01` (group) instead of `CCOF-PROJECT01-STD`/`-PRM`. `Invoke-QsClient` is split into selection
  and `New-QsClientFiles` (unchanged behaviour).
- Open: precedence and chargeback-ID-per-group are assumptions (UNKNOWNS G-A1, G-A2); requirement 9 (G-A3);
  Power BI connector sign-in (G-R3); live verification (G9).

## 2026-10-22 — Admin 3.2.0: project retirement, removal limits, change record

- **Retire project** (V3 project Settings, `POST /api/projects/{id}/retire`, If-Match and the project ID
  repeated in the body). Sets `status: "retired"` and `retiredAt`; edits then return 409
  `project_retired`. The sync removes all memberships of a retired project at its next run without
  reading its groups, outside the removal limits (`src/sync/plan.ts`, `src/sync/run.ts`). Other
  non-active statuses still freeze the project.
- **Removal limits** page and `GET/PUT /api/v3/sync/removal-limits`: an override of
  `SYNC_MAX_REMOVALS_PER_RUN` / `SYNC_MAX_REMOVAL_FRACTION` with reason and expiry (≤ 90 days), stored
  in `adminConfig`. The sync reads it when `SYNC_LIMITS_CONTAINER` is set; a missing, invalid, expired
  or unreadable override falls back to the app settings (`src/sync/removal-limits.ts`).
- **Change record**: every admin change (projects, catalog, removal limits) is written to `adminConfig`
  before it is applied and completed with its result; if it cannot be written, the change is refused
  with 503 `change_log_unavailable` (`admin/src/change-log.ts`). Audit has a Change record / Telemetry
  source switch; project Activity reads the change record. `GET /api/v3/audit/changes`.
- Staged deployment: Stage 3 assignment `sync-limits-reader` (Cosmos Built-in Data Reader on
  `adminConfig`, only with the admin app); Stage 5 sets `SYNC_LIMITS_CONTAINER=adminConfig` with the
  admin app. `tests/Test-StagedStages.ps1` checks both.
- [VDI upgrade](ADMIN-V3-VDI-UPGRADE.md) section 9: admin and sync packages, the sync grant and setting.
- Tests: admin 114, sync 237 (1 skipped), staged 355 checks; 11/11 mutants caught (control load
  failure reported separately); Edge check of retire, removal limits, audit in both themes and as reader.

## 2026-10-22 — Admin 3.1.0: Entra names and admin-only VDI upgrade

- V3 displays current Entra display names/UPNs beside full object IDs in Overview, Chargeback
  Developers, Budgets/Reconciler and Audit/Project Activity. Accounting, CSVs and filters keep IDs.
- Authenticated, bounded Graph lookup using the admin managed identity, enabled with
  `ADMIN_USER_NAMES_ENABLED=true` and Graph application `User.Read.All` with tenant admin consent.
  Missing users, denied permissions and provider failures keep IDs and other data available.
- Names are memory-only. Browser cache uses remaining server freshness, translated for clock
  skew, instead of restarting a five-minute TTL. Server lookup (including token acquisition) and
  browser queue have deadlines; failing batches cancel sibling requests.
- Added [manual VDI upgrade](ADMIN-V3-VDI-UPGRADE.md): existing managed identity consent, SPA
  redirect, private publishing, settings, verification and rollback. No changes to the gateway,
  sync, reconciler, APIM policies or deployed permissions.
- 108 admin tests, build/package, Edge UI/failure checks and the repository packet gate pass.

## 2026-10-21 — Network is the last setup stage

- New stage order: 0 checks, 1 resources, 2 schema, 3 grants, 4 Entra, 5 configuration,
  **6 network**, 7 code and data, 8 acceptance. As in the manual deployment, the customer usually
  builds the network; stages 2-5 do not need it, and Stage 7 requires it.
- `network.mode: verify` is the default: Stage 6 changes nothing and runs
  `scripts/manual/Test-NetworkConfiguration.ps1` (read-only) against the Stage 1 resources; a FAIL
  row stops it. `existing` and `create` (lab) remain opt-in.
- Templates and ARM deployment names follow the numbers: `stage2-schema`, `stage3-grants`,
  `stage5-config` (+ `stage5-api-telemetry`), `stage6-network`. An existing `state.json` moves to
  the new keys on first read (backup `state.layout1.json`).
- Fixes found on the way: the network check never reached Azure (`& az` recursed into its own
  `Az` function), failed on unrelated same-named DNS zones, and changed the CLI default
  subscription (`az account set`); the schema stage could not be rerun after grants; Stage 7 could
  not be rerun after a successful snapshot ([B-16 to B-20](../BUGS-FOUND.md)).
- Portal walkthrough steps and screenshots renumbered to match.

## 2026-10-21 — Portal walkthrough on both Standard v2 deployments

- Playwright walked the guide's 20 Portal steps on the signed-in Lab B/Lab B and Lab A Portals:
  20/20 and 19/20 pass; the remaining Lab A step is the APIs blade staying on "Service is getting
  ready..." while ARM lists the API ([report](archive/STAGED-STDV2-RUNS-2026-10-20.md#portal-walkthrough-with-playwright)).
- Walker fixes in `tests/playwright`: blade-menu navigation for sub-blades without a stable deep
  link, IAM **Role assignments** tab and list filters, reuse of the signed-in tab and its Portal
  host, one re-read for slow blades, literal-string masking. Two weak expectations were tightened;
  a negative control shows the resolver Authentication check fails on the wrong blade.
- The staged guide embeds 13 masked Lab A captures (`docs/runbooks/images/staged-portal`).
  Pages that list people are not published.

## 2026-10-20 — Staged deployment bug bash and live recheck

- Stage 1 shared-RG ownership now uses exact prior deployment resource IDs; the inventory verifier
  ignores unrelated and later-stage resources.
- Stage 2 create-mode retries skip the authoritative network deployment when a VNet already exists
  with saved state, and refuse to rewrite an existing VNet when that state is missing. DNS-link
  checks support earlier deployment outputs.
- Stage 8 acceptance uses the configured project header. Dependency hashes now migrate only when
  saved outputs match exactly or the relevant ARM outputs confirm the stable projection.
- Logged findings B-10 through B-15 in [`BUGS-FOUND.md`](../BUGS-FOUND.md). Offline staged,
  customer-deployment, quickstart and public-manual checks pass. Stage 1, Stage 2 and Stage 8
  acceptance rechecks and the Stage 4 grant recheck pass in both Lab B and Lab A
  ([report](archive/STAGED-STDV2-RUNS-2026-10-20.md)).

## 2026-10-20 — Standard v2 and private Foundry, Lab B and Lab A

- Stage 1 can create a keyless private Foundry account with Claude deployments
  (`foundry-account.bicep`; `modelProviderData` required, API `2025-10-01-preview`).
- Stage 2 integrates a Standard v2 APIM with the VNet (outbound) and creates the Foundry private
  endpoint with its three DNS zones.
- `sharedResourceGroup` and the guarded Stage 1 rerun: what-if must not change resources outside
  the deployment's prefix. State is bound to tenant/subscription/RG. Stage 8 correlates telemetry by
  this run's request IDs.
- Live: Lab B (shared RG) stages 0-8 with 200 responses; Lab A stages 0-8 with new
  Entra objects, Claude blocked by the sandbox subscription, Graph consent refused without an active
  admin role ([report](archive/STAGED-STDV2-RUNS-2026-10-20.md)).

## 2026-10-20 — Manual Portal walkthrough and verification gaps

- Added click paths for the staged guide, Foundry setup prerequisites, Standard v2 outbound
  networking, IAM and Entra checks, and the operations that still need Bicep or CLI.
- Embedded five existing masked Portal screenshots beside the relevant steps. They are
  labelled historical navigation references, not new Lab B/Lab A deployment evidence.
- Real Playwright Portal probes for Lab B and Lab A reached the Microsoft sign-in page.
  Fresh blade captures and the requested Standard v2 runs remain blocked on sign-in and
  confirmation of the separate Lab B/personal Lab B targets.
- Documented unresolved APIM integration, Foundry provisioning, cross-target state reuse
  (reproduced offline) and uncorrelated telemetry acceptance. Bicep compilation and existing
  stage tests pass but do not prove those missing behaviours.
- Playwright verified the rendered guide's five images and internal anchor. A broken-image
  negative control failed as intended, and restoring the image passed.

## 2026-10-20 — Stages 2-8 implemented and run live

- New entry points in `infra/staged`: `stage2-network.bicep`, `stage3-schema.bicep`,
  `stage4-grants.bicep`, `stage6-config.bicep` (+ `stage6-api-telemetry.bicep`), and the driver
  `Invoke-StagedDeployment.ps1` (stages 0-8: preview by default, apply, read-back, state).
  Configuration: `staged.config.example.json`.
- Stage 1: optional APIM moved into `apim-service.bicep` (what-if failed on the conditional scope);
  `BasicV2` allowed; outputs `names` and `apimName` for later stages.
- Live run in a new lab RG after deleting the Stage 1 RG: all nine stages verified, gateway
  401/200/403 matrix, Admin V3 with live chargeback data
  ([report](archive/STAGED-LIVE-RUN-2026-10-20.md), 20 screenshots in `docs/images/staged`).
- Tests: `tests/Test-StagedStages.ps1` (stage boundaries with a negative control, Cosmos
  contract against the quickstart, driver and configuration checks).
- Runbook rewritten: [configurable staged deployment](runbooks/STAGED-DEPLOYMENT-V2.md).

## 2026-10-20 — Stage 1 resources-only proof

- Completed live provider verification of the existing staged templates in an
  isolated new lab RG: 20 template resources at read-back (Application Insights
  later auto-added four Failure Anomalies alert rules, recorded in the report);
  all four private/keyless service checks pass, and no schema, application settings or runtime grants were created.
  Existing inference/admin deployments were not write targets. APIM is deferred.
- Added a scoped work ledger and local Ironclad charter/gate without installing
  hooks or changing CI. The stage contract remains the existing resources-only
  template and recursive offline test.
- Added the Stage 1 [live report](archive/STAGE1-LIVE-VERIFICATION.md) and
  [permission/configuration/runbook](runbooks/STAGED-DEPLOYMENT-V2.md).
- Full packet gate, root regression/type-check/build and 95 admin tests pass.
  Later-stage entry points, Admin V3 Azure acceptance and scale/accessibility
  verification remain pending.
