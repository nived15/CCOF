---
applyTo: "infra/staged/**,**/*.bicep"
description: "Staged deployment rules: stage order, create-only Stage 1, previews, saved state and Bicep."
---

# Staged deployment and Bicep (T3: deployed behaviour)

## Purpose

`infra/staged/Invoke-StagedDeployment.ps1` deployed the customer. Its saved `state.json` must keep working after
every change.

## Invariants

- **DEP-01:** stages run 0 to 8 in order. A stage refuses to run before the stages it reads.
- **DEP-02:** Stage 1 is create-only. Its values never change for an existing resource group.
- **DEP-03:** without `-Apply` a stage only previews (Bicep `what-if` or a printed plan). A real run verifies by
  reading back, and a failed read-back records nothing.
- **DEP-04:** an existing `.staged-state/state.json` keeps working. No stage turns stale without an input change.
- **DEP-05:** ownership is by exact resource ID, never by name prefix. Stages never delete.
- **SEC-02:** Stage 7's App Service Authentication on the resolver admits only APIM's managed identity
  (`infra/staged/Staged.Application.ps1`).
- **DATA-03:** Cosmos container names, partition keys and document IDs (`infra/staged/Staged.Resources.ps1`) are
  contracts. An upgrade runs old and new side by side.

## Key files

- `infra/staged/Invoke-StagedDeployment.ps1` (entry), `infra/staged/Staged.Common.ps1` (state, inputs, ownership),
  `infra/staged/Staged.Resources.ps1` (Stage 1), `infra/staged/Staged.Application.ps1` (Stage 7),
  `infra/staged/main.bicep`.
- `tests/golden/bicep-inventory.json` marks create-only Bicep properties.

## Decisions

- ADR-0031 resource-only Stage 1; ADR-0042 Stage 0 refusals and Stage 6 recovery.
- ADR-0036 Cosmos DB redundancy; ADR-0052 opt-in zone redundancy; ADR-0053 Foundry priority pools.
- ADR-0045 an existing API Management; ADR-0037 user-tag label; ADR-0055 deployment-day evidence.

## Past mistakes

- **Lost local state (G-RESUME):** Stage 1 read-back rejected the Functions subnet Stage 6 had integrated after Cloud
  Shell lost `$HOME`. Read-back must accept every valid state, not only the one it last wrote.
- **`-DotSourceOnly` runs the param block in the caller's scope.** It overwrites `$ConfigPath`, `$StateDirectory`
  and an `[int]` `$Stage`, which also clobbers `$stage`, because PowerShell names are case-insensitive. Copy your
  arguments first and use prefixed names.
- **Stage input hashes cover slices of the config** (`Get-StgStageInput`). Adding a field to a slice turns that stage
  stale for every existing deployment (DEP-04). Default the field so its hash does not move.
- **A Bicep property marked create-only** in `tests/golden/bicep-inventory.json` cannot change for existing
  resources.

## Checks

Run every `tests/Test-Staged*.ps1` before a pull request.

```powershell
pwsh -NoProfile -File tests/Test-StagedStages.ps1
pwsh -NoProfile -File tests/Test-StagedPreviews.ps1
pwsh -NoProfile -File tests/Test-StagedRedeployment.ps1
pwsh -NoProfile -File tests/Test-HarnessCustomerReplay.ps1      # the customer's sealed state stays fresh
node --test tests/harness-golden-bicep.test.ts tests/harness-golden-names.test.ts
az bicep build --file infra/staged/main.bicep --stdout          # Bicep v0.46.1; a local compile, no sign-in
```

## Do not

- **Never run `-Apply`** or any Azure write (rule 1). Previews still call Azure, so leave them to the human too.
- **Customer values** go only in gitignored `.env.*` folders (rule 3).
- Never delete or rename a deployed resource, and never match resources by name prefix (DEP-05).