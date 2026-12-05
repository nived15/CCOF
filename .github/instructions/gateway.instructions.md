---
applyTo: "infra/gateway/**"
description: "Gateway policy rules: model admission, decision versions, request checks, revisions and golden files."
---

# Gateway policy (T3: deployed behaviour)

## Purpose

The APIM policy is the only door to the models. Every change here reaches production through a new gateway revision.

## Invariants

- **SEC-04:** model admission is an exact, case-sensitive, ordinal match against the decision's family policy. Never
  use prefixes, wildcards, `OrdinalIgnoreCase` or date stripping.
- **SEC-05:** `fable` and `mythos` need the `CYB` classification or a `group` with `restrictedFamiliesApproved: true`.
- **SEC-06:** no prompt, response, token or credential in a trace, header or log.
- **DATA-01:** a valid decision has `decisionVersion` exactly `3`, and the cache key starts `ccof-ent:d3:v`. Urgent
  revocation means bumping `keyVersion` (`%%CACHE_KEY_VERSION%%`), not changing the namespace.
- **DATA-02:** the trace source `ccof.usage.v1` and the fields `analytics/ledger.kql` reads are contracts.
- **DEP-06:** deploy only with `infra/gateway/Deploy-GatewayRevision.ps1`, which creates a new non-current revision.
  Never edit the policy in the Portal.

## Key files

- The sources are `infra/gateway/policy/*.template.xml` and `infra/gateway/render.ts` (with `config.ts` and
  `template.ts`). Render with `node infra/gateway/render.ts --config <file> [--out <dir>]`.
- `infra/gateway/Deploy-GatewayRevision.ps1` deploys; only the human runs it.
- Tests extract the C# with `tests/helpers/policy-csharp.ts`; the golden policy is under `tests/golden/`.

## Decisions

- ADR-0039: the policy is deployed as policy fragments.
- ADR-0040 budget guard; ADR-0047 pacing counter per budget and month, corrected by ADR-0051 (a reused budget amount
  resumes its earlier debt).
- ADR-0048 (`0048-request-checks-and-backend-refusals`): path, content type and size checks before forwarding.
- ADR-0035 a person's own usage (`/ccof/me/usage`); ADR-0053 Foundry priority pools.

## Past mistakes

- **Validation exists twice.** The resolver reply is checked in `ccofResolverResult` and a cached decision in
  `ccofCachedDecisionValid`. Change both, or a cached entry and a fresh reply disagree (P7 found both version
  checks untested: P7-DATA01-CACHED, P7-DATA01-REPLY).
- **The restricted-family rule exists twice:** in `ccofModelFamily` (admission) and `ccofAllowedModels` (the models
  a refusal lists).
- **The cached-refusal mapping** passes only `project_selection_required`, `budget_state_unavailable`,
  `budget_exhausted`, `budget_projected` and `aggregate_budget_exhausted`. Everything else collapses to
  `not_authorized` (SEC-03; P7-SEC03-CACHED was untested).
- **Request shape:** path variants were forwarded (GW-2) and chunked bodies reached Foundry (DG-3). Keep
  `tests/gateway-request-checks.test.ts` in step with the template.
- **Pacing:** the guard kept blocking after a budget was raised (DEV-3).
- **C# lives inside XML attributes.** Each `runExpressions` call compiles once (about 1.5 s), so batch the vectors.
- **Line endings:** templates are hashed LF-normalised. Don't rely on `String.Replace` across CRLF/LF; use regexes.
- **Any template change moves the golden policy and the customer digest.**

## Checks

```powershell
node --test tests/gateway-*.test.ts                 # policy C# is compiled and run (needs .NET 10)
node --test tests/harness-scenarios.test.ts         # end-to-end bypass and invariant scenarios
node --test tests/harness-golden-policy.test.ts tests/harness-version-skew.test.ts
pwsh -NoProfile -File tests/Test-GatewayRevisionFragments.ps1
pwsh -NoProfile -File tests/Test-HarnessCustomerReplay.ps1
node harness/run-mutants.mjs --area gateway         # commit first; about 5 minutes
```

## Do not

- Never edit rendered XML (rule 6).
- Update the golden file only with `CCOF_UPDATE_GOLDEN=1`, a reason in the PR and the `golden-change` label (rule 4).
- **Never deploy:** never run `Deploy-GatewayRevision.ps1` without a preview, never use `-MakeCurrent`, never run
  any `az` write (rule 1). Write the command for the human instead.