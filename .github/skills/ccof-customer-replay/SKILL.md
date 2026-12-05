---
name: ccof-customer-replay
description: Run and explain the CCOF customer fixture replay - check that the current staged driver still accepts the customer's pseudonymised configuration and sealed state, with no stage newly refused or stale, using only committed fixtures. Use for T3 deployment changes. Never collects new customer data.
---

# Customer fixture replay (offline)

The replay checks a change against a pseudonymised copy of what the customer runs, committed under
`tests/fixtures/customer/`. Follow `.github/copilot-instructions.md` and `docs/harness/CUSTOMER-FIXTURE.md`.

1. **Run it:** `pwsh -NoProfile -File tests/Test-HarnessCustomerReplay.ps1`. It is also a T3 check in
   `harness/tiers.json`, so `node harness/run-checks.mjs --base main` runs it for T3 changes.
2. **Read the result.** The current staged driver reads the customer's pseudonymised configuration and the state sealed
   with the deployed commit's driver. Every stage the customer's code accepted must still be accepted, stages that were
   already stale must still be reported stale, and nothing else may be refused (DEP-01, DEP-04). It reads files only.
   A failure means the change would break or stale an existing deployment; that is a finding, not a test to fix.
3. **If the fixture itself must change:** stop. Collecting is the owner's job: `harness/customer/Collect-CustomerFixture.ps1`
   needs an Azure sign-in to the customer tenant, and pseudonymising and sealing follow `docs/harness/CUSTOMER-FIXTURE.md`.
   `tests/fixtures/customer/` is a protected path.

Never run the collector, never sign in to Azure, never copy real customer values anywhere (hard rule 3). Report: the
command, its pass and fail counts, and which stage or digest failed, if any.
