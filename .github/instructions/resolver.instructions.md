---
applyTo: "src/resolver/**"
description: "Resolver rules: fail closed, APIM-only callers, collapsed refusals, decision version and Cosmos contracts."
---

# Resolver and authorisation (T3: deployed behaviour)

## Purpose

The resolver decides, for one person and request, whether the gateway may forward it, to which backend, with which
limits. It is called only by APIM's managed identity. A wrong "allow" is a security incident; a wrong "refuse" is an
outage, so every path is tested both ways.

## Invariants

- **SEC-01:** fail closed. Any invalid input, read failure or missing record is a refusal, never an allow
  (`decide.ts`, `select-membership.ts`, `freshness.ts`, `registry-reads.ts`).
- **SEC-02:** only APIM's managed identity may call. `openGate` in `src/resolver/http-handler.ts` refuses when
  platform authentication is off or no principal is present. App Service Authentication is the real gate.
- **SEC-03:** callers learn little about why they were refused (`externalCategory`). Three codes pass through
  because they concern only the caller's own memberships: `project_selection_required`, `budget_exhausted` and
  `aggregate_budget_exhausted` (the gateway names them in its message). Every other reason becomes
  `temporarily_unavailable` or `not_authorized`. Do not add to the pass-through list without an ADR.
- **SEC-05:** `fable` and `mythos` need the `CYB` classification or `restrictedFamiliesApproved: true`.
- **SEC-06:** logs carry reason codes, IDs and counts only; no prompt, response, token or name.
- **SEC-07:** group object IDs authorize; display names are informational only.
- **DATA-01:** `decisionVersion` is `3`. **DATA-02:** the trace source `ccof.resolver.v1` is a contract.
- **DATA-03:** Cosmos container names, partition keys and document IDs (`registry-reads.ts`, `config.ts`).
- **OPS-01:** the function names `resolve`, `health`, `myUsage` never change (`function-app.ts`).

## Key files

- `src/resolver/decide.ts` (the pure decision), `src/resolver/select-membership.ts` (which group),
  `src/resolver/freshness.ts` (stale state), `src/resolver/refusals.ts`, `src/resolver/http-handler.ts`,
  `src/resolver/my-usage.ts`, `src/resolver/registry-reads.ts`, `src/resolver/function-app.ts`.
- Infrastructure side of SEC-02: `infra/staged/Staged.Application.ps1`.

## Decisions

- ADR-0009: only APIM's managed identity can call the resolver (accepted, pending owner review).
- ADR-0034: group-centric onboarding (status still proposed; the code follows it).
- ADR-0035 own usage through the gateway; ADR-0036 Cosmos DB redundancy; ADR-0051 pacing debt on reused budgets.

## Past mistakes

- **G-PREC:** group precedence first compared per-user budgets, not month-to-date spend. Read the owner's decision
  (UNKNOWNS G-A1) and test with exact decimals, ties and missing state.
- Seeded eval tasks show the likely regressions: auth setting treated loosely (SEC-02), internal reasons passed
  through (SEC-03). A refusal path without a test is the usual gap.
- A cached decision and a fresh reply are validated in different places in the gateway; a change to the decision
  shape needs both (see the gateway area file).

## Checks

```powershell
node --test tests/resolver-*.test.ts
node --test tests/harness-scenarios.test.ts tests/harness-golden-names.test.ts tests/harness-version-skew.test.ts
pwsh -NoProfile -File tests/Test-ResolverAuth.ps1
node harness/run-mutants.mjs --area resolver        # commit first
```

## Do not

- Never turn a refusal into an allow to make a test pass, and never add a default that admits on missing data.
- Never trust a caller-supplied identity unless App Service Authentication is on (SEC-02).
- Never call the deployed resolver or a real Cosmos account; integration tests stay on their offline fakes.