---
applyTo: "analytics/**"
description: "Analytics rules: ledger columns and trace sources are contracts, KQL correctness, workbook build, alerts."
---

# Analytics and reporting (T2: contract)

## Purpose

The KQL ledger turns gateway traces into priced usage; budgets, chargeback and the workbook read it. A wrong query
means wrong charges or a missed cut-off.

## Invariants

- **DATA-02:** the trace sources `ccof.usage.v1` and `ccof.resolver.v1` and the output columns of
  `analytics/ledger.kql` are contracts (`analytics/alerts/resolver-base.kql` reads the resolver trace).
- **MON-02:** the ledger reads the five token categories (`cacheWrite5mTokens`, `cacheReadTokens` and the rest);
  do not drop or merge one.
- **SEC-06:** queries read counts and IDs, never prompts or tokens.

## Key files

- `analytics/ledger.kql`, `analytics/budget-events.kql`, `analytics/alerts/` (alert queries),
  `analytics/workbooks/build.ts` (builds the workbook), `analytics/Invoke-LedgerChecks.ps1` (live checks, human only).

## Decisions

- ADR-0025 fixed-price chargeback workbook; ADR-0043 long-term audit archive; ADR-0044 chargeback history.
- ADR-0048 (`0048-request-checks-and-backend-refusals`): a backend 4xx other than 429 prices at zero tokens.

## Past mistakes

- **HIST-LEDGER-GUID:** Kusto typed group IDs as `guid`, so every group request was unattributed. Compare IDs as
  strings explicitly (`tests/ledger-guid-fields.test.ts`).
- **GW-6:** backend refusals before inference made usage partial; they now price at zero.
- Streamed cache tokens are not in the gateway log (K-4, DEV-9): spend is a lower bound.

## Checks

```powershell
node --test tests/ledger-*.test.ts tests/workbook-*.test.ts tests/chargeback-*.test.ts tests/reconciler-ledger.test.ts
node --test tests/harness-golden-names.test.ts
```

## Do not

- Never rename or remove a ledger output column or a trace source; add new ones beside them.
- Never edit a compiled workbook; change `analytics/workbooks/` and rebuild (rule 6).
- Never run `analytics/Invoke-LedgerChecks.ps1`: it calls Azure (`az rest --method post`), which hard rule 1 leaves to
  the human. `analytics/alerts/configuration.ps1` only validates alert settings offline.