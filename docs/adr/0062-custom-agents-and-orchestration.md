# ADR-0062: Custom agents and supervisor-worker orchestration

Status: accepted, 2026-12-05 (merged to `main` by the owner at `70036ed`). Runtime checks in a clean VM, VS Code and
the cloud agent are still to be done (ORCHESTRATION.md section 10). Phase: agentic A5 (`docs/harness/AGENTIC-PLAN.md`). Guide: `docs/harness/ORCHESTRATION.md`.

## Problem

One general agent planned, wrote and reviewed CCOF changes with every tool. Nothing separated a reviewer from a
writer, nothing chose specialists by risk, two writers could edit the same files, results came back as free text,
and a failing check could be retried without limit. The runtimes differ: VS Code's `handoffs` and `agents` fields
work only in its deprecated Local harness; Copilot CLI and VS Code's Copilot harness delegate through a native `task`
tool; the cloud agent uses the `agent` alias; unknown tool names are ignored silently; and subagents that share a
folder share its files.

## Decision

1. **Eight native custom agents** in `.github/agents/`, using only the five fields every runtime documents (`name`,
   `description`, `tools`, `disable-model-invocation`, `user-invocable`): coordinator (`read, search, execute,
   agent`); solution architect, security reviewer, FinOps specialist, test designer and independent reviewer
   (`read, search` only); implementer (`read, search, edit, execute`); documentation specialist (`read, search,
   edit`). No role has web or MCP tools. Only the coordinator delegates; it never edits.
2. **Writers start only by a person** (`disable-model-invocation: true`). The coordinator cannot start a writer, so
   the human gate before implementation and the single-writer rule have a runtime mechanism, not only instructions.
3. **`harness/agents/roles.json`** is the single source for roles, tools, limits and the runtime support matrix;
   `tests/harness-agents.test.ts` keeps every profile equal to it.
4. **Routing from the existing classifier** (`harness/agents/routing.mjs`): specialists by tier, invariants and paths;
   stages plan, define tests, owner approval, implement, evaluate, review (parallel), document, owner approval; stop
   conditions for dependencies, workflows and the charter, protected policy, contracts, production operations,
   releases and T3 human review.
5. **A strict delegation and return contract** (`harness/agents/contract.mjs`): attributable, bounded, evidence-backed
   (`path:line` must exist), no unknown keys (no transcripts); a reviewer gives one verdict and never reviews its own
   task; an approved writer packet becomes the A2 task file only with the owner's dated approval.
6. **Single writer and a bounded loop** (`harness/agents/writers.mjs`): one writer per workspace, no overlapping
   writer scopes, isolated workspaces need an integration owner; at most 3 attempts, escalate after the same failure
   twice, on infrastructure errors or timeouts; stop for a person on a stop condition.
7. **Three skills** in `.github/skills/`: gateway validation, customer replay, release assessment.
8. **A1 and A2 stay the independent layers.** `.github/agents/**`, `.github/skills/**` and `harness/agents/**` are
   T2 `agent-guardrails` (skills T1) and hook-protected (owner-approved).
9. **The session's isolation preflight is run once** by the coordinator or the person who starts the session; read-only
   and documentation agents, which have no shell, rely on it and say so. (Found in a real review run, below.)

## Alternatives

| Alternative | Why not |
| --- | --- |
| VS Code `handoffs` and `agents` allow-lists | Local harness only, which is deprecated (February 2027); ignored by Copilot CLI and the cloud agent. |
| An orchestration server or agent framework | Native custom agents and the `task` tool meet the need; a service adds dependencies, credentials and an attack surface. |
| Let the coordinator delegate to writers | Two writers could run in one folder; the human gate would rest on instructions only. |
| One agent with all tools and role prompts | A prompt is not a permission boundary; a reviewer could edit. |
| `strict-tools-list`, `include-custom-instructions`, `skills` fields | Not in every runtime's schema, or not forwarded by VS Code. |

## Trade-offs

- No portable named-subagent allow-list: the coordinator could call any agent the runtime offers (including
  user-level ones); its instructions name the CCOF agents.
- Human-started writers make the loop slower: a retry after review needs a person to resume the implementer.
- Read-only investigations are expensive: the LIVE-03 run cost 121 AI credits. Packets should name a narrow scope.
- Models drift from the return contract (severity words, evidence without lines); the contract check catches it, and
  a retry costs a session.

## Verification

Offline: `tests/harness-agents.test.ts` (30 tests: configuration, tool permissions, unknown roles, routing, stop
conditions, packets, returns, reviewer independence, single writer and scope conflicts, the loop, runtime support,
skills, task file, worked examples, draft packets); hook protection and tier tests.

Runtime (Copilot CLI 1.0.122-1, throwaway clone, shell denied, repository hooks skipped because the folder was not
trusted; details in `harness/agents/examples/README.md`):

| Check | Result |
| --- | --- |
| Profiles discovered by name (`--agent ccof-...`) | Yes, for every agent used |
| `tools: [read, search]` blocks editing | Yes: with identical neutral instructions, a `[read, search]` profile reported `apply_patch` unavailable and created nothing; a `[read, search, edit]` control created its file |
| A coordinator cannot start a writer (`disable-model-invocation: true`) | Yes: a probe coordinator asked to delegate to `ccof-implementer` reported it was not available as a subagent; no `task` call, no file created (the same probe did delegate to read-only specialists) |
| Native parallel delegation to CCOF specialists | Yes: two `task` calls (`ccof-solution-architect`, `ccof-security-reviewer`) in the background, results by `read_agent`, relayed unchanged; no file changed |
| The real coordinator delegates | **Not shown**: it stopped because the preflight could not run (its stop rule) |
| Global instructions reach custom agents | Yes: agents cited hard rule 9 |
| A file named `AGENTS.md` is loaded as instructions | Yes, in this Copilot CLI session: writing under `docs/harness/` loaded the guide, then named `AGENTS.md`, as custom instructions. The guide was renamed `ORCHESTRATION.md` to keep one instruction source |
| Contract on real output | Caught 3 of 6 real returns: bare-path evidence and a line range past the end of a file, `high`/`medium` and `info`/`minor` severities |
| Evaluator loop | Review: blocked, then contract drift, then valid `approve` (retry, retry, done) |

Independent review (a separate read-only code-review agent, three rounds on the uncommitted diff; every fix test-first):

| Round | Findings | Examples |
| --- | --- | --- |
| 1 | 9 | `__proto__` keys in front matter; list fields not checked as lists; evidence path traversal; draft packets with two writers; stop rules too narrow; YAML input that never ended used all memory |
| 2 | 5 | a stage label let two writers pass; code changes had no review packet; false-positive stops (`az group list`, `git merge-base`) |
| 3 | 2 | stops missed commands in backticks, quotes or ending a sentence; `check-scopes` alone trusted a writer's stage label |

Pending (owner, clean VM): the coordinator's own delegation with a clean preflight; hooks active during delegation
(trusted folder); VS Code and the cloud agent.
