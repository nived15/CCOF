# ADR-0058: Execution isolation for agents

Status: accepted, 2026-12-05 (merged to `main` by the owner at `2fd4849` (2026-12-05)). Phase: agentic A1 (`docs/harness/AGENTIC-PLAN.md`). Runtime verification is still pending (ISOLATION.md section 10).

## Problem

The hard rules forbid Azure and Entra writes, paid model calls and printing secrets. They are Markdown: an agent is
asked to follow them, and nothing stops it. A local Copilot session runs with the operator's own access: on the
workstation used for this programme, the preflight found an Azure CLI token cache and account, a Docker registry
configuration and a GitHub CLI sign-in, and the Copilot CLI sandbox was off. Any command the agent ran could have used
them. The cloud agent is better contained, but its setup steps are not a gate: if a step fails, the agent still starts.

## Decision

1. **The main control is where the agent runs, not what it is told.** Agent work on CCOF happens only on a clean VM
   or equivalent workspace that holds no cloud, Entra, GitHub-write or model credential, no customer data and no
   route to the customer's network (`docs/harness/ISOLATION.md` section 3).
2. **Production credentials and deployment rights stay with the human production operator**, in a separate admin
   environment. This includes read-only Azure access: Copilot writes live read-only commands; the operator runs them.
   This replaces the BUILD-PLAN Part C practice, used in L1, of Copilot running approved read-only `az` commands.
3. **Native sandboxes are turned on where they exist** (Copilot CLI `/sandbox enable` with bypass off and GitHub
   credential injection off; VS Code `chat.agent.sandbox.enabled`), with documented settings only. They are owner
   settings on each machine, not repository files.
4. **An offline preflight detects common mistakes**: `harness/isolation/preflight.mjs` (Node built-ins only). It reads
   variable names, never credential values; checks credential paths by existence, never opening them; prints only
   base-relative paths; and treats an uninspectable path as `UNKNOWN` (exit 2). It is a diagnostic and says so in
   every report.
5. **The Copilot setup workflow runs the preflight before any install**, after setting `CCOF_LIVE_TESTS`,
   `CCOF_LIVE_SMOKE` and `CCOF_UPDATE_GOLDEN` to `0`. Permissions stay `contents: read`; no Azure login, no secrets.
   Approved by the owner on 2026-12-05 (repository rule 8).
6. **A permission matrix** fixes what the planner, implementer, reviewer, evaluation runner and production operator
   may do (`docs/harness/ISOLATION.md` section 7).
7. **A new hard rule** in `.github/copilot-instructions.md` asks for an isolated, credential-free environment and the
   preflight at the start of a session. The guide is not copied into the instructions.

The A1 command-policy module and the eval runner's environment, listed in the first version of the plan, move to A2
(hooks use the command policy) and A3 (the trusted eval environment).

## Alternatives

- **Rely on the hard rules alone.** Rejected: instructions are not a boundary.
- **Make the preflight a hard gate for the cloud agent.** Not possible: GitHub starts the agent even when a setup
  step fails. It stays a visible signal.
- **Read credential files to tell a signed-in cache from an empty one.** Rejected: it would read credential material.
  Existence is enough to say "not isolated"; an empty cache can be removed.
- **Probe the network (instance metadata, private endpoints) from the preflight.** Rejected for now: the preflight is
  offline and deterministic. Network checks are on the owner's checklist.
- **Containers only.** Acceptable only on a credential-free host: a container that mounts the home folder or the
  Docker socket is not isolated.

## Trade-offs

- The operator does more by hand: live read-only checks are no longer run by Copilot.
- A clean VM costs time to set up and keep current.
- The preflight can report false positives (for example a leftover Azure CLI account file with no sign-in) and can
  miss credentials it does not know about. Both are stated in its output.
- With one collaborator there is no independent reviewer, and path-based push rulesets are not available for this
  public personal repository. Protected paths rely on tests, the eval grader and review.

## Verification

- `tests/harness-isolation-preflight.test.ts` (synthetic credentials, temporary folders): clean environment, Azure
  variables, Azure account and token caches, managed identity, other clouds, GitHub, model keys and SSH, live flags,
  uninspectable paths, no value or absolute path in output, exit codes 0 to 3.
- `tests/harness-workflows.test.ts`: the preflight runs after the flags are off and before every install; all three
  flags are written as `0`.
- Four deliberate breakages (uninspectable path treated as absent, a value printed, the golden flag not checked, the
  preflight moved after the installs) were each caught by exactly one test.
- An independent code review found three fail-open bugs in the first version: a linked credential folder counted as
  absent, a differently cased twin could hide a live flag off Windows, and a missing home folder counted as clean.
  Each got a test that failed first, then a fix; the re-review found no new bug.
- **Not verified:** the real VM, sandbox, network and GitHub boundaries. They need the owner's checklist in
  `docs/harness/ISOLATION.md` section 10.
