# Copilot instructions for CCOF (Claude Code on Foundry)

## What this repository is

CCOF routes Claude Code through one Azure API Management gateway to Claude models on Microsoft Foundry.
Access, models, token limits and monthly dollar budgets are set per Entra security group; every request
is charged to a cost code. **It is deployed at a customer.** Treat every change as a change to a running
production system.

| Part | Code | Runs as |
| --- | --- | --- |
| Gateway policy | `infra/gateway/policy/*.template.xml`, rendered by `infra/gateway/render.ts` | APIM policy |
| Resolver | `src/resolver/` | Function App, called only by APIM's managed identity |
| Sync | `src/sync/` | Function App timer, Graph → Cosmos entitlements |
| Reconciler | `src/reconciler/`, `src/cost/`, `config/rate-card.json` | Function App timer, prices usage, writes budget state |
| Admin console | `admin/` (API in `admin/src`, React UI in `admin/ui-v3`) | Separate Function App |
| Developer client | `client/`, `scripts/client/` | Developer workstations |
| Deployment | `infra/staged/` (current), `infra/quickstart`, `infra/manual` (earlier paths) | PowerShell + Bicep |
| Reporting | `analytics/` (KQL, workbook, alerts) | Log Analytics |

## Hard rules (never break these)

1. **No Azure or Entra writes.** Never run `-Apply`, `-MakeCurrent`, `az ... create|update|delete|set`,
   `az rest --method put|patch|post|delete`, role assignments, or Graph writes. You may *write* such commands
   into a file or a reply for the human to run.
2. **No paid model traffic.** Never set `CCOF_LIVE_TESTS=1` or `CCOF_LIVE_SMOKE=1`, and never run
   `scripts/Test-OwnerSmoke.ps1` or Stage 8 yourself.
3. **Never print, log, commit or paste tokens, secrets, connection strings or app-setting values.**
   Customer data goes only into gitignored `.env.*` folders; only pseudonymized fixtures are committed.
4. **Never weaken a test to make it pass.** Do not delete, skip, loosen or re-baseline a test or golden file
   unless the task explicitly says so. A golden-file change needs `CCOF_UPDATE_GOLDEN=1`, a stated reason in
   the PR and the `golden-change` label.
5. **Never edit `config/rate-card.json` entries in place.** Close the old entry with `effectiveTo` and add a new one.
6. **Never edit generated output** (rendered policy, `dist/`, compiled workbooks). Change the source and re-render.
7. **Never push, merge, force-push or change branch protection unless the user explicitly allows it.** Work on a branch;
   the human merges or asks you to merge.
8. **Stop and ask** if a task conflicts with an invariant below, needs a new dependency, or needs a
   change to `package.json`/lockfiles, `.github/workflows/`, or `.ironclad/charter.json`.
9. **Work only in an isolated, credential-free environment**: no Azure, Entra, GitHub-write or model credentials, no
   customer data, no route to the customer's network. Run `node harness/isolation/preflight.mjs` at the start of a
   session; if it does not exit 0, stop and tell the owner. A clean result is a diagnostic, not proof
   (`docs/harness/ISOLATION.md`, ADR-0058).

## Invariants (short form; authoritative list: `harness/invariants.json`)

Cite these IDs in commits, PRs and tests that protect them.

- **SEC-01** The resolver fails closed: any invalid input, read failure or missing record is a refusal, never an allow (`src/resolver/decide.ts`).
- **SEC-02** Only APIM's managed identity may call the resolver; the handler refuses when platform auth is off or no principal is present (`src/resolver/http-handler.ts`, ADR-0009).
- **SEC-03** External refusal reasons are collapsed to a small set (`externalCategory`).
- **SEC-04** Model admission is an exact, case-sensitive match; no prefixes, wildcards or date stripping (`config/model-families.json`).
- **SEC-05** `fable` and `mythos` require the CYB classification or `restrictedFamiliesApproved: true` (ADR-0034).
- **SEC-06** No prompts, responses, tokens or credentials in logs or telemetry; sync reads IDs and account state only.
- **SEC-07** Group object IDs authorize; display names are informational only.
- **MON-01** All spend arithmetic uses `decimal.js`; no floating point (`src/reconciler/compute-ceiling.ts`).
- **MON-02** Exactly five token categories; an unknown category throws (`src/cost/token-categories.ts`).
- **MON-03** The rate card is append-only (rule 5).
- **MON-04** 100 CCU = USD 1; a stored budget keeps its own currency (`src/cost/budget-units.ts`).
- **MON-05** `spent >= budget` means exhausted, ceiling 0, refusal (`src/reconciler/reconcile-person.ts`).
- **MON-06** The reconciler writes nothing unless every read succeeded (`src/reconciler/run.ts`).
- **SYNC-01** A failed group read freezes that project; it is never an empty group (`src/sync/plan.ts`).
- **SYNC-02** Removals are withheld when they exceed both removal limits.
- **SYNC-03** A person in two classification groups keeps the incumbent, or gets neither.
- **SYNC-04** Disabled accounts are not admitted; an unknown account state is not "disabled".
- **DATA-01** `decisionVersion: 3`, cache namespace `ccof-ent:d3`; urgent revocation = bump `keyVersion`.
- **DATA-02** Trace sources `ccof.usage.v1` / `ccof.resolver.v1` and the columns of `analytics/ledger.kql` are contracts.
- **DATA-03** Cosmos container names, partition keys and document IDs are contracts (old and new versions run side by side during an upgrade).
- **OPS-01** Function names `resolve`, `health`, `myUsage`, `syncEntitlement`, `registrySeed`, `snapshotApply`, `reconcileBudgets` and their `AzureWebJobs.<name>.Disabled` settings never change; no hyphens.
- **OPS-02** Timers register only in the app whose `CCOF_APP_ROLE` matches.
- **DEP-01** Stages run 0–8 in order; a stage refuses to run before the stages it reads.
- **DEP-02** Stage 1 is create-only; its values never change for an existing resource group.
- **DEP-03** A preview changes nothing; `-Apply` verifies by read-back; a failed read-back records nothing.
- **DEP-04** An existing `.staged-state/state.json` keeps working; no stage turns stale without an input change.
- **DEP-05** Ownership is by exact resource ID, never by name prefix; stages never delete.
- **DEP-06** The gateway policy is deployed only as a new non-current revision (`infra/gateway/Deploy-GatewayRevision.ps1`), never edited in the Portal.
- **CLI-01** The client config schema and `signInMethod` (`msal` | `azure-cli`) stay compatible; every setup script has a restore script.
- **DOC-01** Commands and parameters shown in docs exist in the scripts they name.

## Find the right context

- **Area rules** in `.github/instructions/` load for the files you touch. Each holds that area's invariants,
  decisions, past mistakes, checks and limits.
- **Anything else:** run `node harness/context/get-context.mjs --paths <files>` (or `--invariant <ID>`). It lists the
  rules, ADRs, past bugs, risks and checks that apply, and why, as links. Do not load all of `docs/`.
- **Trust order:** `harness/invariants.json` and accepted ADRs, then code and tests, then area files, then bug
  records and checkpoints, then Copilot Memory. A lower source never overrides a higher one (`docs/harness/CONTEXT.md`).
- **Resume** a task from its checkpoint (`--checkpoint .env.agent/checkpoints/<taskId>.json`), not from old chat.

## Risk tiers (authoritative: `harness/tiers.json`)

| Tier | Examples | Minimum checks |
| --- | --- | --- |
| T0 docs | `docs/**`, `*.md` | docs tests |
| T1 internal | `tests/**`, `harness/**`, `admin/ui-v3/**` | T0 + affected tests + typecheck |
| T2 contract | `src/contracts/**`, `config/**`, `analytics/**`, `client/**`, guard rails | T1 + `npm test` + golden + compatibility |
| T3 deployed | `src/**`, `infra/gateway/**`, `infra/staged/**`, `**/*.bicep` | T2 + scenarios + customer replay + human review + live lab |

A change takes the highest tier of its files: `node harness/classify-change.mjs --base main` names it and
`node harness/run-checks.mjs --base main` runs its checks.

## Commands

```powershell
npm ci --ignore-scripts --no-audit --no-fund   # root; repeat in admin/ and client/
npm test                                       # every Node and PowerShell suite, offline
node --test tests/<name>.test.ts ; pwsh -NoProfile -File tests/<Name>.ps1
npx tsc -p tsconfig.typecheck.json             # typecheck
npm --prefix admin test ; npm --prefix client test
node .ironclad/gate.mjs --stage pre-commit     # fast gate
```

Requirements: Node.js 22, PowerShell 7, Azure CLI with Bicep, Python, .NET SDK. Keep `CCOF_LIVE_TESTS=0`. Source
files stay under 400 lines and test files under 800 (`.ironclad/charter.json`).

## Agentic engineering programme (A1–A9)

Agent-system work follows `docs/harness/AGENTIC-PLAN.md`, one phase at a time (ADR-0057). Start with
`docs/harness/AGENTIC-HANDOFF.md`; update it before you stop. Hooks (`.github/hooks/ccof-policy.json`) check tool
calls against the owner's `.env.agent/task.json`; never work around a `CCOF <CODE>` refusal (`docs/harness/HOOKS.md`).
Never read eval answers or edit eval tasks, hidden tests or results (`docs/harness/EVALS.md`).

## How to work on any task

1. Say which tier the change is and which invariants it touches, before editing.
2. **Bug fix:** first write a test that fails for the reported reason, then fix, then show it passes.
   **Feature:** write the tests that define it first. **Docs:** check every command against the script.
3. Make the smallest change that does the job. Do not refactor or reformat unrelated code.
4. Run the checks for the tier. Report the commands you ran and their pass/fail counts; never claim a
   check passed that you did not run.
5. Update `docs/CHANGELOG.md` and `docs/STATUS.md`; add an ADR in `docs/adr/` for any decision that changes
   behaviour, a contract or an invariant (next free number after the highest existing one).
6. End with: summary, tier, invariants touched, files changed, test evidence, docs updated, ADR (yes/no),
   anything the human must do (for example a live check).