---
name: ccof-release-assessment
description: Prepare a read-only CCOF release assessment for the owner - classify everything since main, list required and manual checks, invariants touched, golden or contract changes, ADR status, open risks and evidence gaps, and give a recommendation. The release decision stays with the owner.
---

# Release assessment (read-only)

Use this before the owner decides whether to merge or release. Follow `.github/copilot-instructions.md`. You assess;
you never merge, push, tag or deploy (hard rules 1 and 7), and a release decision is always the owner's.

1. **Scope:** `node harness/classify-change.mjs --base main` - the tier, every file, invariants touched, unmatched or
   ambiguous files.
2. **Checks:** `node harness/run-checks.mjs --base main --dry-run` lists every required check; the manual ones (human
   review, live lab for T3) stay open until the owner records them. Show which checks have recorded results and which
   do not.
3. **Context:** `node harness/context/get-context.mjs --paths <changed files>` for the ADRs (note any that are proposed
   or superseded), past bugs and open risks.
4. **Contracts and golden files:** any change under `tests/golden/`, `src/contracts/`, `config/` or the decision
   version is listed with its reason, label and ADR, or flagged as missing.
5. **Agent guard rails:** any change under `.github/agents/`, `.github/hooks/`, `harness/hooks/` or `harness/agents/`
   is listed for the owner (`node harness/agents/orchestrate.mjs check` must pass).
6. **Status:** `docs/STATUS.md`, `docs/CHANGELOG.md` and the handoff in `docs/harness/AGENTIC-HANDOFF.md` describe the
   change and its open owner actions.

Report as a table: item, evidence (command and counts, or file and line), status (done, missing, owner check). End
with one recommendation: `ready for owner review`, `not ready` (with the blocking items) or `stop and ask`.
