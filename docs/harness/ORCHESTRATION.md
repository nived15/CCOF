# Custom agents and orchestration (agentic A5)

This guide is deliberately not called `AGENTS.md`: Copilot loads any file with that name as instructions for the
files below its folder (seen in this phase), and the repository keeps one source of instructions.

Decision: [ADR-0062](../adr/0062-custom-agents-and-orchestration.md). Profiles: `.github/agents/`. Skills:
`.github/skills/`. Registry and checks: `harness/agents/`. Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).

A supervisor (the coordinator) plans and delegates; specialists investigate or review in their own context and
return a short, structured result; one writer changes files after the owner approves. Everything uses native Copilot
custom agents and subagents. There is no orchestration server and no agent framework.

## 1. Roles

| Agent | Role | Tools | Started by |
| --- | --- | --- | --- |
| `ccof-coordinator` | Owns the task: context, routing, delegation, checks, stop conditions, report | read, search, execute, agent | A person |
| `ccof-solution-architect` | Design options, ADRs, contracts, upgrade compatibility | read, search | Coordinator or a person |
| `ccof-security-reviewer` | Identity, authorisation, model admission, fail closed, secrets, network, agent permissions | read, search | Coordinator or a person |
| `ccof-finops-specialist` | Decimal arithmetic, rate card, budgets, reconciliation, chargeback, history | read, search | Coordinator or a person |
| `ccof-test-designer` | Failing cases, boundaries, scenarios, acceptance criteria | read, search | Coordinator or a person |
| `ccof-independent-reviewer` | Compares the result with criteria, invariants and ADRs; one verdict | read, search | Coordinator or a person |
| `ccof-implementer` | The single writer for code and tests, test-first | read, search, edit, execute | **Only a person** (`disable-model-invocation: true`) |
| `ccof-documentation-specialist` | Authorised docs, ADR drafts, status; checks commands against scripts | read, search, edit | **Only a person** (`disable-model-invocation: true`) |

`harness/agents/roles.json` is the single source for this table; `tests/harness-agents.test.ts` keeps every profile
equal to it. Profiles use only the fields all three runtimes document: `name`, `description`, `tools`,
`disable-model-invocation`, `user-invocable`. No role has `web` or MCP tools.

## 2. The flow (sequential, with parallel investigation and review)

| Stage | Who | Notes |
| --- | --- | --- |
| Plan | Coordinator, then the routed investigators in parallel | `node harness/agents/orchestrate.mjs route --paths <files> --text "<task>"`; context from `node harness/context/get-context.mjs --paths <files>` |
| Define tests | Test designer | Only for code or test changes |
| **Approve packet** | **Owner** | The owner approves the implementer packet and writes `.env.agent/task.json` from `orchestrate.mjs task-file <packet> --approved-at <date> [--phase <label>]`, which refuses a non-writer or invalid packet and checks its output with the A2 hook validator |
| Implement | Implementer (started by the owner) | Test-first, inside the packet's paths; A2 hooks refuse other writes |
| Evaluate | Coordinator | `node harness/run-checks.mjs --base main`; the loop in section 5 |
| Review | Independent reviewer, plus routed security or FinOps reviewers, in parallel | Only after an implementer; never the role that wrote it |
| Document | Documentation specialist (started by the owner) | Only when operator or design documents change |
| Final review | Independent reviewer | Reviews the documents after the documentation specialist |
| **Approve merge** | **Owner** | Merge, push and release are the owner's |

## 3. Risk-based routing

`harness/agents/routing.mjs` takes the result of `harness/classify-change.mjs` (one source for tiers and invariants):

- **Solution architect:** tier T2 or T3, contract paths, or an ADR.
- **Security reviewer:** any SEC invariant, or resolver, sync, gateway, staged deployment, admin API, client,
  workflow, hook, isolation or agent paths.
- **FinOps specialist:** any MON invariant or DATA-02, or money, ledger, chargeback or rate-card paths.
- **Test designer and implementer:** any code or test file. **Documentation specialist:** a docs-only change, or
  documents beyond STATUS and CHANGELOG.
- **Independent reviewer:** always.

Examples: a docs-only change gets the coordinator, the documentation specialist and the reviewer; an admin UI change
gets no architect, security or FinOps review; a gateway policy change gets all three investigators.

## 4. Delegation and return contract

A **packet** (`harness/agents/contract.mjs`): `taskId`, `parentTaskId`, `role`, `objective`, `baselineCommit` (full
SHA), `tier`, `invariants`, `allowedPaths`, `tools` (a subset of the role's), `context` (`manifest` command and
`refs`, never pasted documents), `resultFormat: "ccof-return-v1"`, and optionally `stage` (each role has its own:
`plan`, `define-tests`, `implement`, `evaluate`, `review`, `document`, `final-review`), `workspace` (`shared` or
`isolated:<folder>` with an `integrationOwner`) and `reviews` (`{taskId, role}`, reviewer only).

A **return**: `taskId` and `role` equal to the packet's (attribution), `outcome` (`complete`, `partial`, `blocked`,
`failed`), at most 20 `findings` (`id`, `severity` blocker, concern or note, `claim`, `evidence`, `invariant`),
`evidenceRefs`, `assumptions`, `requiredValidation`, `recommendedAction`, `blockers`, and `changedFiles` for writers
only. Evidence is `path:line` (the line must exist), `command: ...`, `test: ...` or `doc: ...`. Text is short and
unknown keys are refused, so no conversation is carried back. A reviewer's action starts with `approve`,
`changes-needed` or `stop-and-ask`, and a reviewer never reviews its own task.

Check with `node harness/agents/orchestrate.mjs check-pair -` (standard input `{"packet": ..., "return": ...}`).

## 5. Single writer and the evaluator loop

- **One writer per workspace.** Subagents that share a folder share its files. `scopeConflicts` refuses two writers
  in one workspace in the same stage, and any overlap between writer scopes even across stages (one file has one writer
  per task). A writer's stage comes from its role, not from the packet's label. `check-scopes` also runs the packet
  check on each packet. Draft packets give the documentation specialist the documents and the implementer the rest. Genuinely independent work uses separate
  `isolated:` workspaces (for example git worktrees), each with an `integrationOwner` who merges them.
- **Writers start only by a person**, so the coordinator can never start two of them.
- **Loop** (`nextAction`): use the failing deterministic checks as feedback; at most 3 attempts; escalate after the
  same failure twice in a row, on an infrastructure error or timeout, or when a run produced no checks; stop for a
  person on a stop condition.

## 6. Stop conditions (a person decides)

A dependency or manifest change; a workflow or charter change; a protected policy, register or golden change; an
architectural contract change (contract paths or a DATA invariant); a production operation in the task (`-Apply`,
`-MakeCurrent`, a gateway deployment, an Azure write, live or paid tests, push or merge); a release; and the T3 human
review. `harness/agents/routing.mjs` lists them for every route; the protected-path list is read from
`harness/hooks/policy.json`, so the stop and the hooks never disagree. The operation patterns are a deterministic
aid, not a complete list: a task can describe an operation in words they do not match.

## 7. Runtime support (checked 2026-12-05)

| Capability | Copilot CLI | VS Code (Copilot harness) | Cloud agent | VS Code Local (deprecated, Feb 2027) |
| --- | --- | --- | --- | --- |
| Profiles in `.github/agents/` | Yes | Yes | Yes | Yes |
| Tool aliases read, search, edit, execute, agent | Yes | Yes | Yes (no web or todo) | read and search named |
| Delegation | `task` tool; `/fleet` for parallel todos | `task` tool | `agent` alias | `agents` allow-list |
| `handoffs` | Ignored | Ignored | Ignored | Yes |
| Named subagent allow-list (`agents`) | No | No | No | Yes |
| `disable-model-invocation` blocks delegation | Yes (verified on 1.0.122-1) | Yes | Yes (automatic use) | Yes, unless listed in `agents` |
| Skills in `.github/skills/` | Yes | Yes | Not checked | No |

Gaps: no portable way to limit **which** subagents the coordinator may call (only Local has `agents`); handoffs are
Local-only, so human gates are instructions plus `disable-model-invocation` on writers; unknown tool names are
ignored silently, which the agent test refuses; VS Code does not forward some Copilot fields (`strict-tools-list`,
`include-custom-instructions` and others), so CCOF does not use them.

## 8. What is enforced and what is not

| Control | Status |
| --- | --- |
| Profile tool lists | **Enforced by the runtime**: verified in Copilot CLI 1.0.122-1 that `[read, search]` removes editing (section 9); not verified in VS Code or the cloud agent |
| Profiles equal their approved role | **Enforced** by `tests/harness-agents.test.ts` (offline) |
| Writes outside the approved paths, protected paths | **Enforced** by the A2 hooks when they run (`docs/harness/HOOKS.md`) |
| Credentials and network | **Only** by the A1 environment (`docs/harness/ISOLATION.md`); profiles do not isolate anything |
| Routing, contract, single writer, loop limits | **Checked** by `harness/agents/` when the coordinator runs it; a model can skip a step |
| Human gates | `disable-model-invocation` on writers (runtime) plus instructions; nothing stops a person from starting a writer early |

## 9. Runtime verification

Disposable Copilot CLI 1.0.122-1 sessions in a throwaway clone (shell denied; hooks skipped because the folder was not
trusted), 2026-12-05. Details: `harness/agents/examples/README.md`; table: ADR-0062, Verification.

- **Verified:** profiles are found by name; `tools: [read, search]` removes the edit tool (controlled pair: the
  `[read, search, edit]` control wrote its file); a coordinator cannot start `ccof-implementer`; parallel native
  delegation to `ccof-solution-architect` and `ccof-security-reviewer` with results relayed unchanged; global
  instructions reach custom agents; the contract caught 3 of 6 real returns; the review loop converged in 3 attempts.
- **Not shown:** the real coordinator's own delegation (it stopped at its preflight rule on this `UNSAFE`
  workstation); hooks during delegation; VS Code; the cloud agent.
- **Cost:** a broad two-agent read-only investigation used 121 AI credits; narrow packets used 1 to 13.

## 10. Owner checks (pending)

1. On the clean VM, in Copilot CLI: `/agent` lists the eight `ccof-*` agents; each read-only agent refuses to edit
   when asked; the coordinator delegates to a named specialist.
2. In VS Code (Copilot harness): the Agent Customizations editor lists the eight agents without errors.
3. On GitHub: the cloud agent lists the agents for this repository.
4. Decide whether organisation-level agents are allowed (`customAgents.defaultLocalOnly` in Copilot CLI).
