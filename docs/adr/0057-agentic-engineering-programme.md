# ADR-0057: Agentic engineering programme (A1–A9)

Status: accepted, 2026-12-05 (merged to `main` by the owner at `2fd4849` (2026-12-05)). Packet: agentic programme setup.

## Problem

CCOF is deployed at a customer, and an agent (GitHub Copilot) does much of the engineering. The harness from
ADR-0056 checks the *code* an agent produces: invariants, golden files, scenarios, mutants and an eval bank. It does
not control or measure the *agent* itself:

- The hard rules (no Azure writes, no paid traffic, no secrets) are only written down. Nothing stops a session that
  tries `-Apply`, and the L1 command allow-list was not kept.
- The eval grader inherits the developer's environment and runs hidden tests next to files the agent may edit.
- Copilot has never been scored, and no one can say which instructions, prompts or tools help.

## Decision

1. Improve the agent system in nine phases, A1 to A9 (`docs/harness/AGENTIC-PLAN.md`): execution isolation, lifecycle
   hooks, a trusted eval environment, context engineering, custom agents, trajectory evals, a scored baseline,
   ablation, and continuous evaluation.
2. Build on the ADR-0056 harness. Reuse `classify-change.mjs`, `run-checks.mjs`, `run-eval.mjs`, the task bank,
   `tiers.json` and the guidance test. Add no npm dependency and no service.
3. One phase at a time, each on its own branch, each ending with a completion report and an updated handoff
   (`docs/harness/AGENTIC-HANDOFF.md`), which is the start point for the next session.
4. Track each phase as `NOT_STARTED`, `IN_PROGRESS`, `IMPLEMENTED`, `VERIFIED`, `BLOCKED` or `COMPLETE`, and keep
   repository state, runtime behaviour and human-controlled settings apart (`docs/harness/AGENTIC-STATUS.md`).
5. Deterministic checks are the gates. Hooks are a guard rail, not a security boundary: in this Copilot CLI build a
   `preToolUse` hook that times out lets the call run, and repository hooks run only once the folder is trusted.
   The stronger control is an environment with no Azure sign-in (A1).
6. Changes to `harness/tiers.json`, `harness/invariants.json`, workflows, the charter or manifests stay owner-approved,
   as the repository instructions require.

## Alternatives

- **Replace the harness with a new agent framework or hosted eval service.** Rejected: duplicates working, tested
  tools; adds dependencies and a new place for customer data to leak.
- **Do everything in one change.** Rejected: too large to review for a production system; later phases depend on
  measurements from earlier ones.
- **Score Copilot first (A7 before A1–A6).** Rejected as the main order: without isolation (A1) a run could reach
  Azure, and without A3/A6 the score cannot be trusted or does not see refusals. A8 still measures each component by
  turning it off, so the value of each phase is shown.
- **Model-graded (LLM-as-judge) scoring as a gate.** Rejected: not deterministic. It may be added later as advice only.

## Trade-offs

- Slower: nine reviewed phases instead of one push.
- Some phases need owner work (folder trust, branch protection, model budget) that Copilot cannot do, so a phase can
  be `IMPLEMENTED` but not `VERIFIED` for a while.
- Hooks and agents depend on Copilot surface features that change; each phase records the build it was verified on.

## Verification

- Setup: the T0 and T1 checks listed by `node harness/run-checks.mjs --base main --dry-run` pass (recorded in the
  handoff). No runtime behaviour, contract or invariant changes.
- Each phase: its acceptance criteria and required tests in the plan, with evidence in its completion report.
