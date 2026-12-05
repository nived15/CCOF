---
name: ccof-gateway-validation
description: Validate a CCOF gateway policy change offline - render the policy from its templates, run the compiled-C# policy tests, scenarios, golden policy, version skew, revision-fragment and customer replay checks, and report counts. Use for any change under infra/gateway. Never deploys.
---

# Gateway validation (offline)

Use this for any change under `infra/gateway/`. Follow `.github/copilot-instructions.md` and
`.github/instructions/gateway.instructions.md`. Everything here is offline; nothing reaches Azure.

1. **Classify and get context.**
   `node harness/classify-change.mjs --base main` (expect T3) and
   `node harness/context/get-context.mjs --paths <changed gateway files>`.
2. **Render from source.** Change only `infra/gateway/policy/*.template.xml` and `infra/gateway/render.ts`, never
   rendered XML (rule 6). Render to a scratch folder to inspect it:
   `node infra/gateway/render.ts --config <config file> --out <scratch folder>`.
3. **Run the checks** and record pass and fail counts for each:

   ```powershell
   node --test tests/gateway-*.test.ts                 # compiles and runs the policy C# (needs .NET 10)
   node --test tests/harness-scenarios.test.ts
   node --test tests/harness-golden-policy.test.ts tests/harness-version-skew.test.ts
   pwsh -NoProfile -File tests/Test-GatewayRevisionFragments.ps1
   pwsh -NoProfile -File tests/Test-HarnessCustomerReplay.ps1
   ```

4. **Both validation paths.** A decision is checked in `ccofResolverResult` (fresh reply) and
   `ccofCachedDecisionValid` (cache). A change to one needs the same change and a test in the other (P7-DATA01-CACHED,
   P7-DATA01-REPLY in `harness/context/bugs.json`).
5. **Golden policy.** If the golden test fails because the policy changed on purpose, stop: an update needs
   `CCOF_UPDATE_GOLDEN=1` only with the owner's approval, a reason in the pull request and the `golden-change` label.
6. **Mutants (after a commit):** `node harness/run-mutants.mjs --area gateway` (about 5 minutes).

Never run `infra/gateway/Deploy-GatewayRevision.ps1`, a Stage 5 apply, `-MakeCurrent` or any `az` command. A
gateway deployment is the owner's: it goes out only as a new non-current revision (DEP-06; see LIVE-03 in
`docs/UNKNOWNS.md`). Report: each command, its counts, and anything the owner must still check live.
