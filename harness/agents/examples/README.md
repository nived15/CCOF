# Worked examples (agentic A5)

Both examples ran on 2026-12-05 in a throwaway clone of `harness/a5` in the system temp folder (remote removed, not
cloud-synced), with Copilot CLI 1.0.122-1, model "auto" (set by an administrator; one session reported
gpt-6.1-terra), and `--deny-tool shell` on every session. The clone's folder was not trusted, so the repository hooks
(A2) were skipped: these runs tested agent profiles, not hooks. The owner allowed these disposable sessions; the
workstation preflight was `UNSAFE` (recorded exception). Session transcripts are kept outside the repository.

`node harness/agents/orchestrate.mjs check` validates `packets.json` and `returns.json`; `tests/harness-agents.test.ts`
also checks the other files below.

## syn-001: synthetic offline task (sequential workflow and the evaluator loop)

Task: "add a boundary test that a rate-card entry whose effectiveTo equals its effectiveFrom is refused".

| Stage | What happened | File |
| --- | --- | --- |
| Route | `route` gave T3; architect, FinOps, test designer, implementer, reviewer; security and docs skipped; stop: T3 human review | `packets.json` (made by `orchestrate.mjs packets`) |
| Define tests | A real `ccof-test-designer` session (6 `view` calls, no edits, 6.5 credits) found the equal case already covered and proposed the missing 1 ms neighbours. Return valid. | `returns.json` [0] |
| Implement | In the clone, the A5 builder (this Copilot CLI session, acting under the implementer rules, as the owner-started writer) added the proposed test. Real results: new test 1 pass; money suites 327 tests, 324 pass, 0 fail, 3 skipped; scenarios and golden rate card 67 pass; typecheck pass; two weakened guards each made the new test fail. The test was not added to this repository. | `returns.json` [1] |
| Review, attempt 1 | Real `ccof-independent-reviewer`: `blocked`, "the required preflight cannot be run under the reviewer's no-commands restriction". Fix: read-only profiles now rely on the session's preflight. | `review-attempts.json` [0] |
| Review, attempt 2 | `approve`, but severities `info` and `minor` broke the contract. Fix: profiles name the three severities. | `review-attempts.json` [1] |
| Review, attempt 3 | `approve`, contract valid. | `review-attempts.json` [2] |
| Loop | `nextAction` over the three attempts: retry, retry, done (limit 3). | `history.json` |

The reviewer cites lines of the clone's new test, which are not in this repository; the test ignores only those.

## live-03: read-only investigation (parallel delegation)

Packets for `ccof-solution-architect` and `ccof-security-reviewer`, from `orchestrate.mjs packets`, kept read-only.

- The real `ccof-coordinator` **refused to delegate**: "the required isolation preflight cannot run with shell access
  disabled". That is its stop rule working; it means the coordinator's own delegation could not be shown on this
  workstation.
- A neutral probe coordinator (tools `read, search, agent`, created only in the clone) then delegated the two packets.
  The transcript shows two native `task` calls with `agent_type` `ccof-solution-architect` and
  `ccof-security-reviewer`, both in the background (parallel), and their results collected with `read_agent`. No
  file changed. Cost: 121 AI credits in 4 minutes (about 900,000 input tokens): broad read-only investigations are
  expensive.
- The relayed results are identical to what the subagents returned. Both are attributable to their packets, and the
  contract refuses both: the architect cited files without line numbers in `evidenceRefs` and a line range that ends past the end of `infra/gateway/Deploy-GatewayRevision.ps1` (line 63 of 61); the security reviewer used
  `high` and `medium` as severities. They are kept unmodified in `raw-returns.json`.
- Substance (checked by hand against the code): a Stage 5 `-Apply` passes the rendered policy to
  `infra/staged/stage5-config.bicep`, which deploys `infra/quickstart/modules/apim-api.bicep` under the plain
  `apiId` - the current revision - while `infra/gateway/GatewayDeploy.psm1` creates a separate `;rev=` revision. This
  confirms LIVE-03. Nothing was fixed or deployed; the fix is an owner decision (`docs/UNKNOWNS.md`).
