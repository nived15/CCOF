---
applyTo: "admin/src/**,admin/openapi.yaml"
description: "Admin API rules: Entra caller checks, read/write split, group-only console, safe text and exports."
---

# Admin API (T3; `admin/openapi.yaml` is T2)

## Purpose

The admin Function App lets authorised people onboard groups, set budgets and read chargeback. It runs separately
from the gateway apps and validates the caller's Entra token itself.

## Invariants

No register invariant has its code here, but these apply to what the API writes and shows:

- **SEC-06:** no token, secret or prompt in a log or response.
- **SEC-07:** group object IDs authorize; display names are labels only.
- **MON-03:** rate-card history is append-only; a new or closed entry may not take effect in the past
  (`admin/src/rate-cards.ts`).
- **DATA-03:** the `projects` container (partition key `/projectId`) and document IDs are contracts
  (`admin/src/cosmos-store.ts`).
- **OPS-01:** the admin function names are pinned by `tests/harness-golden-names.test.ts`.

## Key files

- `admin/src/auth.ts` (tenant, audience, scope, allowed clients, admin role), `admin/src/api.ts`, `admin/src/v3.ts`
  (read-only views), `admin/src/groups.ts`, `admin/src/backend-settings.ts`, `admin/src/text-rules.ts`,
  `admin/src/export.ts`, `admin/src/cosmos-store.ts`.
- `admin/openapi.yaml`: the published API contract.

## Decisions

- ADR-0054 the console manages groups only; ADR-0046 a group's backend and models are checked against the deployment.
- ADR-0032 directory user labels; ADR-0037 one user-tag label; ADR-0044 chargeback history in Cosmos DB.

## Past mistakes

- **AO-6:** invisible-only names and bidi overrides were accepted. Keep shared text checks in
  `admin/src/text-rules.ts`, used by server and console, and the CSV formula protection with them.
- `create` never upserts and `replace` always carries `If-Match` (`cosmos-store.ts`): do not drop concurrency checks.
- K-8: `admin/tests/api.test.ts` fails when the checkout path has spaces (environment, not code).

## Checks

```powershell
npm --prefix admin test
node --test tests/harness-golden-admin-api.test.ts tests/harness-golden-names.test.ts
```

## Do not

- Never widen who may call or write (`auth.ts`) without an ADR and the owner's approval.
- Never return a secret, token or raw Graph payload; never log display names.
- Never change `admin/openapi.yaml` incompatibly; it is a contract (T2).