# ADR-0059: Copilot lifecycle hooks as a policy guard rail

Status: accepted, 2026-12-05 (merged to `main` by the owner at `2fd4849` (2026-12-05)). Phase: agentic A2 (`docs/harness/AGENTIC-PLAN.md`). Runtime verification is still pending (HOOKS.md section 7).

## Problem

A1 (ADR-0058) put the main boundary around *where* an agent runs. Inside that environment, nothing checked *what*
the agent did at the moment it did it: a session could still try `-Apply`, turn on live tests, push, or edit the
invariant register, and the only defences were the hard rules in Markdown and later review. Copilot now runs hooks
before and after each tool call, so a check can run at that moment.

## Decision

1. **Use the documented Copilot hooks "version 1" file**, `.github/hooks/ccof-policy.json`, with camelCase events:
   `sessionStart`, `userPromptSubmitted`, `preToolUse`, `postToolUse`, `postToolUseFailure`, `agentStop`,
   `subagentStart`, `subagentStop`, `errorOccurred`, `sessionEnd`. The schema was checked against GitHub Copilot CLI
   1.0.121-2's built-in documentation and the GitHub hooks reference. The Claude Code-format (VS Code Local harness)
   is not supported.
2. **Keep the policy runtime-independent** (`harness/hooks/policy/`) and the runtime-specific code in one adapter
   (`harness/hooks/adapter-copilot.mjs`) and one entry point. Node.js built-ins only.
3. **Judge parsed commands and canonical paths, not substrings.** Shell text is parsed for bash, PowerShell and cmd;
   nested shells, substitutions and script blocks are judged too; paths are resolved with `realpath`; Windows
   spellings (case, trailing dots, alternate data streams, device paths) cannot dodge a rule. What cannot be read is
   refused or escalated.
4. **Only take permissions away.** `deny` and `ask` are returned; `allow` returns nothing, so the runtime's own
   approval prompts and rules still apply.
5. **Require an owner-written task context** (`.env.agent/task.json`): approved write paths, git subcommands, shell
   mode, network mode and any protected paths. Without it, only reads are allowed. The A1 preflight runs on every
   call; an unclean result blocks shell, writes and network unless the task records an owner exception.
6. **Record safe metadata only**, through an allow-list of fields with fixed shapes: never prompts, commands,
   arguments, output or error messages.
7. **Protect the guard rail.** `.github/hooks/**`, `harness/hooks/**` and `harness/isolation/**` are a new T2 tier
   rule, `agent-guardrails` (owner-approved change to `harness/tiers.json`, 2026-12-05), and protected paths in the
   policy itself.

## Isolation exception for this phase

The A1 owner checklist was not done and the preflight on the build workstation was `UNSAFE` (Azure CLI and GitHub CLI
sign-ins). On 2026-12-05 the owner chose to continue A2 as a **recorded, offline-only exception**: no `az`, no `gh`,
no network except official documentation, no push, no live or paid operation. Because a disposable Copilot session
would need network and model traffic, **runtime discovery and enforcement were not tested** and remain an owner
check (`docs/harness/HOOKS.md` section 7). The exception ends with this phase.

## Alternatives

- **A deny-list of command substrings.** Rejected: quoting, nesting and aliases defeat it.
- **Return `allow` for safe calls.** Rejected: it could bypass the runtime's own approval prompt.
- **One adapter per surface now (VS Code Local harness, Claude Code format).** Deferred: different schema, preview,
  and not used here. The policy is reusable when it is needed.
- **Log full tool calls for later review.** Rejected: transcripts can hold secrets and customer data (SEC-06 spirit).

## Trade-offs

- **Fail-open on timeout.** Both the CLI and GitHub document that a hook timeout lets the call run. The hooks keep
  their own work far below `timeoutSec`, but this is why they are a guard rail and A1 stays required.
- **Hooks can be switched off** by the user (`disableAllHooks`, `disabledHooks`, VS Code `chat.useHooks`, folder
  trust), and the cloud agent reads them only from the default branch.
- **Friction.** In `allowlist` mode, commands outside the offline list are asked about. `sandbox-attested` reduces this
  on the owner's word that the OS sandbox is on, which the hook cannot verify.
- **Residual gaps.** A rule list cannot foresee every program; an approved command can behave unexpectedly; a secret
  placed in a file name inside the approved paths would be recorded. Three review rounds each found new shell-parsing
  bypasses (9, then 8, then 3); the parser is a best effort over large languages, not a proof.

## Verification

- `tests/harness-hooks-shell.test.ts`, `tests/harness-hooks-policy.test.ts`, `tests/harness-hooks-adapter.test.ts`:
  allowed and denied calls, missing task, unknown tools, invalid JSON and arguments, traversal, junctions, Windows
  spellings, hard links, protected and generated files, chained and indirect execution, process failure, a stdin that
  never closes, secret redaction, session correlation, unsupported events, subagent and session-end records, and the
  hook file's schema.
- Deliberate breakages (junctions not followed, push allowed, nested commands skipped, trace keeping every field, hook
  error not denied, allow returned to the runtime) were each caught.
- An independent code review found nine fail-open classes (typographic quotes, `${ }` substitutions, code-running
  keywords and `ForEach-Object` members, missed live-flag forms, `cd -`/`popd`, git output files, restores, `-c` and
  `GIT_*` variables, test-runner arguments, `sed`/`sort`/`uniq`/`tree` output, and wildcard or bare `.env` reads). All
  32 literal cases returned `allow` before the fix; each now has a test and is refused or escalated. Fixing them
  exposed one more: a write to a folder holding protected files, now refused.
- A second review round found eight more (PowerShell here-strings, bash `$'…'` strings, `return <script>`,
  pipeline-bound write paths, brace expansion, run-time-built variable names, `git grep -O`, `find -fprintf`/`-fls`).
  17 of 18 inputs returned `allow` before the fix; all are now refused or escalated, with tests.
- A third, time-boxed round found three more (a quote inside a PowerShell `${name}`, the `--%` stop-parsing token, and
  abbreviated value parameters on piped write cmdlets), each confirmed in real `pwsh` with harmless stand-ins. All
  are fixed with tests. The review did not end with "none"; residual bypasses are expected (see Trade-offs).
- **Not verified:** discovery and enforcement in a live Copilot CLI, cloud agent or VS Code session.
