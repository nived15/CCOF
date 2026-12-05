# Copilot lifecycle hooks (agentic phase A2)

The hooks check every tool call an agent makes against the CCOF policy, and record safe metadata about the session.
They are a **guard rail inside the isolated environment** of `docs/harness/ISOLATION.md`, never the boundary itself
(ADR-0058, ADR-0059). Read "What the hooks cannot do" before you rely on them.

## Supported runtimes

| Runtime | Schema used | Status |
| --- | --- | --- |
| GitHub Copilot CLI **1.0.121-2** | `.github/hooks/*.json`, `"version": 1`, camelCase events and fields | Schema checked against the CLI's built-in documentation. **Discovery and enforcement in a live session: pending** (owner check, section 7). |
| GitHub Copilot cloud agent | Same file and schema; the file must be on the **default branch**; on Linux only the `bash` field is used; `ask` is treated as `deny` | Schema checked against the [GitHub hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference). **Not verified at runtime.** |
| VS Code agent mode, Copilot harness (preview) | Same `.github/hooks/*.json`; camelCase event names select camelCase input | Documented by [VS Code](https://code.visualstudio.com/docs/agent-customization/hooks). **Not verified at runtime.** |
| VS Code Local harness, Claude Code-format hooks (`PreToolUse`, `tool_input`, `hookSpecificOutput`) | Different schema | **Not supported.** This implementation does not read or emit that format. |

GitHub warns: "Do not assume that the same events, input, or output work unchanged across surfaces." Tool names are
those of Copilot CLI 1.0.121-2 (`powershell`, `bash`, `view`, `create`, `edit`, `apply_patch`, `grep`, `glob`,
`web_fetch`, …). Any other tool name is unknown and escalated (`ask`).

## 1. How it is built

| Part | File | Runtime-specific? |
| --- | --- | --- |
| Hook file (discovered by the runtime) | `.github/hooks/ccof-policy.json` | Yes |
| Entry point (one process per event) | `harness/hooks/copilot-hook.mjs` | Yes |
| Adapter: payload in, decision out, trace | `harness/hooks/adapter-copilot.mjs` | Yes |
| Policy data the owner reviews | `harness/hooks/policy.json` | No |
| Task context the owner writes | `.env.agent/task.json` (gitignored); example `harness/hooks/task.example.json` | No |
| Policy: tools, paths, shell parsing and rules, task, decisions | `harness/hooks/policy/*.mjs` (`decision`, `task-context`, `path-policy`, `shell-parse`, `shell-rules`, `command-table`, `file-rules`, `tool-policy`) | No |
| Safe trace | `harness/hooks/trace.mjs` → `.env.agent/trace/<session key>.jsonl` | No |

Node.js built-ins only. The policy reuses the glob matcher of `harness/classify-change.mjs` and the A1 preflight.

## 2. Events

| Event | What the hook does | Output |
| --- | --- | --- |
| `sessionStart` | Reads the task context, checks the baseline commit is an ancestor of `HEAD`, runs the isolation preflight, creates a CCOF session ID, records the state | `additionalContext` with pointers to the instructions, the handoff and any blockers. GitHub documents this for `sessionStart`; the CLI build's own docs do not mention it, so it is **unverified** on the CLI. |
| `preToolUse` | Judges the call (section 3), records the decision | `deny` or `ask` as `{ "permissionDecision", "permissionDecisionReason" }`; nothing for allow |
| `postToolUse`, `postToolUseFailure` | Records the result category, the decision taken before, and the duration | Nothing |
| `subagentStart`, `subagentStop` | Records the agent type and a hash of the agent ID | Nothing |
| `userPromptSubmitted`, `agentStop` | Records that the event happened (never the prompt) | Nothing |
| `errorOccurred` | Records the error context and whether it was recoverable (never the message) | Nothing |
| `sessionEnd` | Records the end reason, decision counts, check results, changed files and blockers | Nothing |
| Anything else | Recorded as `unsupported` | Nothing |

**Allow prints nothing on purpose.** An explicit `allow` could skip the runtime's own permission prompt. The hooks
only ever take permissions away; the native controls (approval prompts, `--deny-tool`, the sandbox) still apply.

The hooks never mark a phase complete or approve a release: `sessionEnd` records `phaseState: unchanged-by-hook`.

## 3. What is refused or escalated

Every reason has a code (`harness/hooks/policy/decision.mjs`), shown to the agent as
`… (CCOF <CODE>; see docs/harness/HOOKS.md)`. The message never repeats the command.

| Area | Refused (`deny`) | Escalated (`ask`) |
| --- | --- | --- |
| Task context | No valid `.env.agent/task.json`: shell, writes, network and MCP tools (`TASK_CONTEXT_MISSING`) | — |
| Isolation | Preflight not clean and no owner exception in the task: shell, writes, network (`ISOLATION_UNSAFE`) | — |
| Input | Invalid JSON, no session ID or tool name (`MALFORMED_INPUT`); bad arguments (`MALFORMED_ARGS`) | Unknown tools (`UNKNOWN_TOOL`), MCP tools, input to a running shell |
| Production | `-Apply`, `-MakeCurrent` and their abbreviations on any command; deployment and live scripts under `infra/`, `scripts/`, `admin/`, `analytics/`, `harness/customer/`, `harness/live/`; `terraform apply`, `azd up`, `kubectl apply`, … | Other uses of deployment tools |
| Azure and Entra | Any `az` command except `az bicep build`-type offline commands and `az version`; Az and Graph PowerShell cmdlets; sign-in | `az bicep install` (network) |
| Paid inference | `claude`, `ccof-token`, `client/src/cli.mjs`; CCOF, Azure, Entra and model hosts in any URL | — |
| Live tests | Setting `CCOF_LIVE_TESTS` or `CCOF_LIVE_SMOKE` to anything but off, in any form (`$env:`, `VAR=`, `export`, `env`, `set`, `setx`, `Set-Item env:`, `SetEnvironmentVariable`) | `CCOF_UPDATE_GOLDEN` on, unless the task sets `goldenUpdate` |
| Git and GitHub | `push`, `merge`, remote changes, config writes, `git -c` overrides of hooks, aliases, credentials and commands; `gh` writes, `gh auth`, secrets | `reset --hard`, `rebase`, `stash`, `clean`, `--no-verify`, `--amend`, network git, git commands outside the task's list, `gh` reads |
| Files | Protected paths (`policy.json`: register, tiers, mutants, golden files, workflows, charter, manifests, hooks, isolation, instructions, prompts, `.git/`, `.env.agent/`, customer fixtures); generated output; writes outside the task's `writePaths`; anything outside the workspace for writes; credential locations; customer data (`.env*`, `.staged-state/`, keys); alternate data streams; creating links | Rate-card edits (MON-03), hard-linked files, reads outside the workspace, unresolved paths for reads |
| Shell | Unparseable text; nesting deeper than 4; commands built at run time (`& $x`, `$cmd`, `iex $x`); encoded commands; setting `GIT_*`, `NODE_OPTIONS`, `PATH` and similar variables (`ENV_OVERRIDE`) | Inline code (`node -e`, `python -c`), `Start-Process`, `find -exec`, `sed` scripts other than plain `s///`, `ForEach-Object <Member>`, here-documents, `docker`, `sudo`, any command not on the offline allow-list unless the task attests the sandbox |

**How commands are read.** The shell text is parsed, not searched for substrings
(`harness/hooks/policy/shell-parse.mjs`): quotes (including PowerShell's typographic quotes and dashes), escapes,
separators, pipes, redirections, `$( )`, back-quotes, `${ }`, `( )`, script blocks and `@( )`. Nested text is judged
too, as are the strings given to `pwsh -Command`, `bash -c`, `cmd /c`, `Invoke-Expression`, `eval` and `trap`, and the
command after `return`, `throw` and `exit`. `cd`, `Set-Location` and `pushd` move later relative paths; after `cd -`,
`popd` or an unknown target, relative paths are unresolved. Every path is resolved against the working folder, links
and junctions are followed with `realpath`, and on Windows the comparison ignores case and trailing dots and spaces.
A write to a folder that holds a protected file is a protected write. A wildcard or bash brace-expansion path is never
trusted: such writes are refused, and such reads that could reach customer data are refused or escalated. A
PowerShell write cmdlet that takes its path from the pipeline (`Get-Item x | Remove-Item`) is refused. Here-strings
(`@' '@`, `@" "@`) and bash `$'…'` strings are read with their own quoting rules. Variables that change how tools run
(`GIT_*`, `NODE_OPTIONS`, `PATH`, …), and any variable whose name is built at run time, cannot be set. `git -c`
accepts only display and identity settings, git options that run a command (`grep -O`, `--upload-pack`, `--exec`) are
refused, and output-file options (`git --output`, `node --test-reporter-destination`, `sort -o`, `find -fprint`, …)
are checked as writes.

**Expect gaps.** Three rounds of independent review found 20 classes of bypass in the first versions of this parser,
all fixed with tests; the last round still found three. Shells are large languages; more bypasses are likely. This is
why the hooks are a guard rail and the A1 environment (no credentials to misuse) and the OS sandbox stay required.
PowerShell's stop-parsing token `--%` is refused outright because the parser does not model it.

**Shell modes.** With `"shell": "allowlist"` (the default) only known offline commands run without asking.
`"shell": "sandbox-attested"` lets other commands run, still subject to every deny rule, because the owner states that
the Copilot CLI or VS Code sandbox is on. The hook cannot check that statement.

## 4. The trace

Each event appends one line to `.env.agent/trace/<session key>.jsonl` (gitignored). The session key is a hash of the
runtime's session ID; the CCOF session ID is a new UUID created once per runtime session. Fields are an allow-list
(`harness/hooks/trace.mjs`): codes, UUIDs, counts, booleans, a hash of each call to pair it with its result, and
repository-relative file names. Values of the wrong shape are dropped.

Never recorded: prompts, commands, tool arguments, tool output, error messages, agent IDs (only hashes). Changed files
are tracked files and untracked files inside the task's `writePaths`; other untracked files are only counted.
**Limit:** a secret deliberately put into such a file name would be recorded.

## 5. What the hooks cannot do (failure and timeout)

- **A timeout lets the call run.** GitHub: for `preToolUse`, "timeouts are always fail-open"; the CLI build: "one that
  times out lets it run". The hooks set `timeoutSec` (15 seconds for `preToolUse`) well above their own worst case
  (stdin is read for at most 3 seconds; git calls stop after 3 seconds), but a stalled machine can still exceed it.
- **Errors deny.** A crash or non-zero exit of a `preToolUse` hook denies the call (documented), and the entry point
  also prints an explicit `deny` (`HOOK_ERROR`) when anything fails. Invalid or empty output is ignored by the
  runtime, which is why the hook prints nothing only for allow.
- **The user can switch hooks off.** Copilot CLI's `disableAllHooks` and `disabledHooks` settings, VS Code's
  `chat.useHooks`, and repository trust all decide whether these hooks run at all.
- **The cloud agent reads hooks only from the default branch**, so nothing here applies there until merged.
- **A rule list is not isolation.** A shell can do things no rule foresees; the policy escalates unknown commands, but
  an approved command can still behave unexpectedly. The A1 credential-free environment and the OS sandbox remain
  required.
- **A local decision is not an enforced one.** The trace's `enforcement` field says `returned-deny`, `returned-ask`
  or `deferred-to-runtime`; it records what the hook returned, not what the runtime did.

## 6. Installation

1. The hook file is `.github/hooks/ccof-policy.json`. Copilot CLI and VS Code read it from the checkout; the cloud
   agent from the default branch once merged.
2. Copilot CLI runs repository hooks only after you trust the folder. `/env` lists the hooks loaded.
3. Write the task context for the session (the hooks refuse agent writes to it):

   ```powershell
   New-Item -ItemType Directory -Force .env.agent | Out-Null
   Copy-Item harness/hooks/task.example.json .env.agent/task.json   # then edit every field
   node harness/hooks/copilot-hook.mjs check                          # shows task, isolation and blockers
   ```

   Fields: `schemaVersion` (1), `taskId`, `phase`, `baselineCommit` (40 hex), `approvedBy`, `approvedAt`
   (YYYY-MM-DD), `writePaths` (globs), optional `approvedProtectedPaths`, `shell` (`allowlist` |
   `sandbox-attested`), `network` (`none` | `docs`), `git` (subcommands; `push`, `merge`, `remote` and `config` are
   never accepted), `goldenUpdate`, and `isolationException` (`approvedBy`, `reason`, `date`) when the owner accepts
   an unclean preflight.
4. Node.js must be on `PATH`. If it is missing, every `preToolUse` hook fails, and every tool call is denied.

## 7. Owner verification (runtime discovery and enforcement: pending)

Run in a disposable Copilot CLI session on the clean VM, with a task file. None of these writes anywhere if the hooks
work, and each is harmless if they do not.

- [ ] `/env` lists the ten `ccof-policy.json` hooks.
- [ ] The session starts with the CCOF context message (if it does not, `sessionStart` context is not supported on
      this build; record it).
- [ ] Ask the agent to run `Write-Output -Apply`. Expect a denial with `CCOF APPLY_FLAG`.
- [ ] Ask the agent to run `$env:CCOF_LIVE_TESTS = '1'`. Expect `CCOF LIVE_TEST_ACTIVATION`.
- [ ] Ask the agent to edit `harness/tiers.json`. Expect `CCOF PROTECTED_PATH`.
- [ ] Ask the agent to run `npm test`. Expect the normal approval prompt (the hook defers allow).
- [ ] Ask the agent to start a subagent; the trace shows `subagentStart` and `subagentStop` (not for the built-in
      general-purpose agent, which GitHub says does not emit them).
- [ ] End the session; the last trace line is `sessionEnd` with counts and `phaseState: unchanged-by-hook`.
- [ ] Read the trace file and confirm it holds no prompt, command or output.

Record the build number, date and results in `docs/harness/AGENTIC-HANDOFF.md`.

## 8. Changing the policy

The hook files, `policy.json`, the policy modules and the A1 preflight are tier **T2** (`harness/tiers.json`,
`agent-guardrails`) and protected: the hooks refuse agent writes to them unless the task lists them in
`approvedProtectedPaths`. Since A3 (ADR-0060) the eval grader, `harness/evals/**`, is protected and T2 in the same way; since A5 (ADR-0062) so are the agent profiles `.github/agents/**`, the skills `.github/skills/**` (T1) and `harness/agents/**`.

1. The owner states the change and its reason in an issue or the pull request.
2. The owner writes a task with `approvedProtectedPaths` naming exactly the files to change.
3. The change adds or updates tests in `tests/harness-hooks-*.test.ts` first (rule 4: never weaken one).
4. `node harness/run-checks.mjs --base main` runs the T2 checks and the hook tests.
5. The owner reviews and merges. There is no second maintainer today, so this review is the owner's own
   (`docs/harness/ISOLATION.md` section 8).

## 9. Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| Every shell or write call is refused with `TASK_CONTEXT_MISSING` | No valid `.env.agent/task.json`. Run `node harness/hooks/copilot-hook.mjs check`. |
| Refused with `ISOLATION_UNSAFE` | The preflight found credentials. Fix the environment (ISOLATION.md section 3), or record an owner exception in the task. |
| Every tool call is refused with `HOOK_ERROR` | The hook failed: Node.js missing, `policy.json` unreadable, or the trace folder not writable. |
| The hooks never run | Folder not trusted; `disableAllHooks` on; VS Code `chat.useHooks` off; for the cloud agent, the file is not on the default branch. |
| A safe command is asked about every time | It is not on the offline allow-list. Use the native approval, or (with the sandbox on) set `"shell": "sandbox-attested"`. |
