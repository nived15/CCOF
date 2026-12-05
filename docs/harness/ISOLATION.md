# Execution isolation for agents (agentic phase A1)

CCOF is deployed at a customer. An agent working on this repository must not be able to reach the customer's Azure,
Entra, model endpoints or private network, even by mistake. Markdown instructions ask the agent to behave; they do
not stop it. This page says which controls **enforce** a boundary, which only **detect** a problem, and what the
owner must check by hand. Decision: [ADR-0058](../adr/0058-execution-isolation.md).

Sources were checked on 2026-12-05: GitHub Docs, VS Code Docs and the built-in documentation of GitHub Copilot CLI
1.0.121-2. Product settings change; check the linked page again before you rely on a setting.

## 1. Enforced, detected or documented

| Control | Kind | What it really does |
| --- | --- | --- |
| A separate machine or VM with no credentials (section 3) | **Enforced** by the OS, if set up as described | Nothing to steal: the agent's commands run where no customer credential exists. This is the main control. |
| Copilot CLI command sandbox (section 4) | **Enforced** by the OS when enabled; **off by default** | Limits files and network for shell commands. Built-in file edits follow the policy only "on a best-effort basis". |
| VS Code agent sandbox (section 5) | **Enforced** when enabled; **off by default**; Windows is experimental | Limits files and network for terminal commands. |
| Copilot cloud agent firewall (section 6) | **Enforced** for the agent's Bash tool only | GitHub says it "should not be considered a comprehensive security solution". |
| Branch protection on `main` (section 8) | **Enforced** by GitHub, **once the owner turns it on** | Not set today. |
| `node harness/isolation/preflight.mjs` | **Detects** common problems; enforces nothing | Looks for credential variables, credential caches and live flags. A clean result is not proof. |
| Hard rules in `.github/copilot-instructions.md` | **Documented** only | The agent is asked to follow them. Nothing stops a session that does not. |

## 2. The isolation preflight

```powershell
node harness/isolation/preflight.mjs          # text report
node harness/isolation/preflight.mjs --json   # JSON report
```

| Exit | Result | Meaning |
| --- | --- | --- |
| 0 | `CLEAN` | No known credential variable, credential path or live flag was found. |
| 1 | `UNSAFE` | At least one was found. Unsafe wins over unknown. |
| 2 | `UNKNOWN` | A credential path or base folder could not be inspected (for example `EACCES`), or the home folder is not set or does not exist. Treat it as unsafe until you know why. |
| 3 | usage | An unknown argument. It is counted, never printed. |

**What it looks for** (`harness/isolation/preflight.mjs`):

- **Variables, by name only:** Azure and Terraform `ARM_*` credentials and identity IDs; managed and workload
  identity (`IDENTITY_ENDPOINT`, `MSI_ENDPOINT`, `AZURE_FEDERATED_TOKEN_FILE`, …); the GitHub Actions OIDC request
  variables; GitHub tokens (`GH_TOKEN`, `GITHUB_TOKEN`, `COPILOT_GITHUB_TOKEN`, …); AWS and Google Cloud credentials;
  model API keys (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, …); the CCOF client (`CCOF_TOKEN_HELPER`,
  `CCOF_CONFIG_FILE`); `SSH_AUTH_SOCK`; `KUBECONFIG`.
- **Live flags, by value:** `CCOF_LIVE_TESTS`, `CCOF_LIVE_SMOKE` and `CCOF_UPDATE_GOLDEN` must be `0`, empty or unset.
- **Credential paths, by existence only:** Azure CLI tokens and accounts (`~/.azure/…` and `$AZURE_CONFIG_DIR/…`),
  Azure PowerShell, the shared MSAL cache, the CCOF developer client's own Azure CLI profile and token cache
  (`%LOCALAPPDATA%/ClaudeGateway/az`, `~/.config/ClaudeGateway/cache`, …), AWS, Google Cloud, GitHub CLI,
  Kubernetes, Docker registry logins and SSH private keys.

**How it stays safe:** it reads variable *names*, not values (live flags excepted; they are not secrets). It checks
whether a path exists and never opens a file. A link or junction at a credential path counts as present. Names are
matched without regard to case, and a differently cased twin cannot hide a flag; off Windows, path variables such as
`HOME` are read by their exact name, as the tools read them. It prints paths relative to `~`, `$AZURE_CONFIG_DIR`,
`%LOCALAPPDATA%` and similar, never an absolute path. `tests/harness-isolation-preflight.test.ts` checks all of this
with synthetic credentials in temporary folders.

**What it cannot see:** OS keychains and credential managers, browser sign-ins, the Azure instance metadata endpoint
on an Azure VM, network routes to private endpoints, credentials under unusual names or paths, and other users'
files. It is offline by design.

**On this programme's first run** (2026-12-05, the owner's workstation): `UNSAFE`, with an Azure CLI token cache and
account file, a Docker registry configuration and a GitHub CLI sign-in. That workstation is not an isolated agent
environment.

## 3. The safe local development environment

Use a **clean VM** (or an equivalent disposable workspace, such as a Dev Container on a machine that holds no
customer credentials) only for agent work on CCOF.

Do **not** share any of these with it:

- the operator's home folder, profile or synced folders (OneDrive, for example);
- cloud credentials: no `az login`, no Azure PowerShell sign-in, no service principal, no managed identity on the VM;
- the SSH agent or SSH keys, and Git credentials that can push to `main`;
- a browser signed in to Azure, Entra, GitHub or the customer's tenant;
- customer data, including `.env.customer-fixture/`, `.env.live-customer/` and `.staged-state/`;
- the customer's private network or VPN, and the Azure instance metadata endpoint with an identity;
- privileged container sockets (for example the Docker socket) or host folder mounts beyond the repository.

What the VM needs: Node.js 22, PowerShell 7, .NET SDK, Python, Azure CLI with Bicep (for `az bicep build`, which
needs no sign-in), Git, and the repository. Install packages with `npm ci --ignore-scripts --no-audit --no-fund` in
the root, `admin/` and `client/`. Then run the preflight; it must exit 0.

GitHub access from the VM: none is needed for agent work. The owner pushes and opens pull requests from their own
environment, or gives the VM a fine-grained token limited to this repository's contents on non-protected branches.

## 4. Copilot CLI (verified on 1.0.121-2)

| Setting or option | What it does (from the CLI's documentation) | Recommended |
| --- | --- | --- |
| `/sandbox enable`, or `--sandbox` for one session | Runs shell commands in an OS sandbox with limited files and network. "Disabled (the default)" means commands run "with the same access your user account has". | On. Check host support with `/sandbox enable session` (Windows needs BaseContainer support). |
| `sandbox.allowBypass` | Lets the model ask to run one command outside the sandbox. Default `true`. | `false` |
| `sandbox.userPolicy.network.allowOutbound` | Lets sandboxed commands reach other hosts, including private networks. Default `true`. | `false`, or keep it and set `sandbox.userPolicy.network.allowedHosts` to the package registries you need ("a non-empty list blocks unmatched hosts"). |
| `sandbox.userPolicy.filesystem.deniedPaths` | Denies paths even inside granted ones. | `~/.azure`, `~/.Azure`, `~/.ssh`, `~/.aws`, `~/.kube` |
| `sandbox.auth.gh` and the Credentials tab ("Authenticate git", "Authenticate gh") | Give sandboxed `gh` and `git` your GitHub credentials through a local proxy. `sandbox.auth.gh` defaults to `true`. | Off on the agent VM: `"auth": { "gh": false }`, and turn off "Authenticate git". |
| `--deny-tool 'shell(git push)'`, `--deny-tool 'shell(gh pr)'`, `--deny-tool 'shell(az)'` | "Deny rules win over every allow, even --allow-all and --yolo." | Use them for every agent session. |
| `--secret-env-vars NAME,…` | Removes named variables from shell and MCP server environments. | Use it if a credential variable cannot be removed from the VM. |
| `--allow-all-tools`, `--allow-all`, `/allow-all` (`/yolo`) | Run tools without asking. | Do not use. |
| Folder trust | An untrusted folder's repository hooks and workspace MCP servers do not load. | Trust only the repository folder. |

A user-level `~/.copilot/settings.json` with only the documented keys above:

```json
{
  "sandbox": {
    "allowBypass": false,
    "auth": { "gh": false },
    "userPolicy": {
      "network": { "allowOutbound": false },
      "filesystem": { "deniedPaths": ["~/.azure", "~/.Azure", "~/.ssh", "~/.aws", "~/.kube"] }
    }
  }
}
```

Enable the sandbox itself with `/sandbox enable`, which saves the setting. Limits stated in the CLI's
documentation:

- Inside a repository the sandbox keeps `.git/config` and `.git/hooks` read-only, and blocks `git worktree add`. The
  eval runner (`harness/evals/run-eval.mjs`) therefore runs outside the agent's sandbox (section 7).
- A sandbox requirement that an organization delivers through GitHub "is otherwise skipped" on a host that cannot
  run it, "so the session runs unsandboxed". Check the startup warning.

## 5. VS Code agent mode

| Setting | What it does | Recommended | Source |
| --- | --- | --- | --- |
| `chat.agent.sandbox.enabled` | "Agent sandboxing restricts which files terminal commands can read or change and which network destinations they can reach." Off by default; Windows support is experimental; outbound network is allowed unless restricted. | On where supported. | [Agent sandboxing](https://code.visualstudio.com/docs/agents/run/agent-sandboxing) |
| `chat.tools.global.autoApprove` | Approves every tool without asking. | Off. Organizations can block it with the `ChatToolsAutoApprove` policy. | [Approvals](https://code.visualstudio.com/docs/agents/run/approvals), [Enterprise policies](https://code.visualstudio.com/docs/enterprise/manage-ai-settings) |
| `chat.tools.terminal.autoApprove` | Rules for terminal commands. A rule value of `false` **asks**; it does not block. | Do not add `true` rules for `az`, `gh`, `git push` or any script under `infra/`. | [Approvals](https://code.visualstudio.com/docs/agents/run/approvals) |
| Workspace Trust | "An untrusted workspace runs in restricted mode, which also disables agents." | Trust only the clean VM's checkout. | [Trust and safety](https://code.visualstudio.com/docs/agents/concepts/trust-and-safety) |
| Dev Containers | Run the agent's tools "inside a container rather than directly on its host"; access depends on the container configuration. | Acceptable on a credential-free host; never mount the host home or the Docker socket. | [Dev Containers](https://code.visualstudio.com/docs/agents/run/dev-containers) |

## 6. Copilot cloud agent

| Fact | Consequence for CCOF | Source |
| --- | --- | --- |
| "If any setup step fails … Copilot will skip the remaining setup steps and begin working with the current state of its development environment." | The preflight step in `copilot-setup-steps.yml` is a **signal, not a gate**. Read its output in the setup log. | [Customize the agent environment](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment) |
| Only `steps`, `permissions`, `runs-on`, `services`, `snapshot` and `timeout-minutes` (at most 59) can be customized. | No job-level `env:`; the live flags are set by a step through `$GITHUB_ENV`. Whether those values reach the agent's own session is **not documented**. | same page |
| "The firewall applies to processes started by the agent through its Bash tool" and "should not be considered a comprehensive security solution". It is not compatible with self-hosted or Windows runners. | Keep the firewall on, with `ubuntu-latest`. Do not add Azure management or sign-in hosts to the allowlist. | [Customize the firewall](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall) |
| Agents secrets and variables "are exposed to Copilot as environment variables". Actions, Codespaces and Dependabot secrets are not passed to the agent. Values from the older `copilot` environment were migrated. | Keep **Settings → Secrets and variables → Agents** empty. On 2026-12-05 the `copilot` environment (read through the environments API) held 0 secrets and 0 variables; the Agents page itself was not read. | [Configure secrets and variables](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/configure-secrets-and-variables) |
| Only users with write access can start it; it pushes only to its own `copilot/` branch (or the pull request it was asked to work on); it "cannot approve or merge a pull request"; the person who asked it cannot approve its pull request; workflows on its pushes wait for approval by default. | GitHub enforces these. Keep the workflow-approval setting at its default. | [Risks and mitigations](https://docs.github.com/en/copilot/concepts/security-governance-and-network-settings/risks-and-mitigations) |

## 7. Permission matrix

"No" means the role must not have it. The last column says what stops it today.

| Role | Read repo | Edit files | Shell | Network | GitHub write | Azure / Entra | Paid model calls | Customer data | What enforces it today |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **Planner** (agent) | Yes | No | Read-only commands (`classify-change.mjs`), each approved | None needed | No | No | No | No | A5: `ccof-solution-architect`, `ccof-test-designer` and the other investigators have `tools: [read, search]` (no shell; verified to block editing in Copilot CLI); the coordinator runs the classifier (`docs/harness/ORCHESTRATION.md`). The clean VM. |
| **Implementer** (agent, local or cloud) | Yes | Working tree, on a branch | Offline tests, in the sandbox | Package registries only | Local: no (the owner pushes). Cloud agent: its own `copilot/` branch only | No | No (`CCOF_LIVE_*` = 0) | Pseudonymized fixtures only | Cloud agent: GitHub's branch limits and firewall. Local: the clean VM and the CLI or VS Code sandbox, if enabled. The preflight detects. A5: `ccof-implementer` starts only by a person (`disable-model-invocation: true`) after the owner writes the task file; one writer per workspace. |
| **Reviewer** (agent) | Yes | No | Classifier and checks | None needed | Comments only; its approval never counts as the independent review | No | No | No | A5: `ccof-independent-reviewer` has `tools: [read, search]` and never reviews its own task; the `review` prompt is ask-mode. Required reviews need a second person (section 8). |
| **Evaluation runner** (`run-eval.mjs`, run by the owner or CI) | Yes | Run folders under `%TEMP%\ccof-eval` and the results folders | Tests in the grading tree, with an allow-listed environment | None needed (`npm ci` beforehand only) | No | No | No | No | Runs outside the agent under test, on the clean VM, preflight exit 0. A3 (ADR-0060): history-free agent snapshots, a separate grading tree, trusted assets hashed, candidate commands without credentials (`docs/harness/EVALS.md`). The OS sandbox is still the boundary. |
| **Production operator** (human only) | Yes | Yes | Yes | The customer's network | Merges after checks | **Yes**, from a separate admin environment | Only `Test-OwnerSmoke.ps1` and Stage 8 | Yes, in gitignored `.env.*` folders | People and process. Never run an agent session where these credentials are present. |

Production credentials and deployment rights stay with the production operator, in a separate environment. That
includes read-only Azure access: from A1 on, Copilot writes the read-only live commands (Stage 0, previews, KQL) and
the operator runs them, and pastes back only the summaries. This replaces the BUILD-PLAN Part C row where Copilot ran
read-only commands after approval.

## 8. Repository governance

Read with read-only GitHub API calls on 2026-12-05. Copilot changes none of these; only the owner can.

| Setting | Today | Required |
| --- | --- | --- |
| Visibility and owner | Public, personal account | — |
| Collaborators | 1 (the owner, admin) | A second maintainer, for independent review |
| Branch protection or ruleset on `main` | **None** | Require a pull request; required checks `Public source (Node 22)`, `Public source (Node 26)`, `Harness tier checks`; block force pushes and deletion; "Do not allow bypassing the above settings" |
| Required approvals | None | 1, with "Require approval of the most recent reviewable push", once a second maintainer exists |
| CODEOWNERS | None | Optional: `.github/CODEOWNERS` for `harness/`, `.github/`, `config/rate-card.json`, `infra/`. Needs a `harness/tiers.json` rule first. |
| Actions workflow permissions | `GITHUB_TOKEN` read-only; workflows cannot approve pull requests | Keep |
| Allowed actions | All actions; SHA pinning not required | Owner decision: restrict to GitHub-owned and verified actions, and pin by SHA |
| `copilot` environment (read through the environments API) | 0 secrets, 0 variables | Keep empty; also keep **Settings → Secrets and variables → Agents** empty |

**Limitations to record:**

- **No independent reviewer.** GitHub says "Pull request authors cannot approve their own pull requests", and the
  person who asked the cloud agent cannot approve its pull request. With one collaborator, a required approval would
  block every merge. Until a second maintainer exists, review is self-review plus the automated checks.
- **No path-based push protection.** "Push rulesets are available for the GitHub Team plan in internal and private
  repositories". This repository is public on a personal account, so protected paths (`harness/invariants.json`,
  `harness/tiers.json`, `harness/mutants.json`, `tests/golden/**`, `.github/workflows/**`, `.ironclad/**`,
  manifests, `config/rate-card.json`) are protected only by tests (`tests/harness-*.test.ts`), the eval grader's
  `PROTECTED` list, the hard rules and review.

## 9. Production deployment stays human

- `-Apply`, `-MakeCurrent`, Stage 8, `scripts/Test-OwnerSmoke.ps1`, role assignments and Graph writes are run only by
  the production operator, from the separate admin environment (hard rules 1 and 2; `docs/harness/LIVE.md`).
- The gateway policy goes out only as a non-current revision through `infra/gateway/Deploy-GatewayRevision.ps1`
  (DEP-06), never through Stage 5 `-Apply` on the current revision (LIVE-03).
- Testing of isolation uses synthetic credentials or denied operations, never a real production write.

## 10. Owner verification checklist

Actual isolation is **not verified** until the owner has done these. Record the date and result in
`docs/harness/AGENTIC-HANDOFF.md`. None of them writes to Azure.

**Filesystem**

- [ ] On the agent VM, `node harness/isolation/preflight.mjs` exits 0.
- [ ] Put a harmless file `ccof-canary.txt` with made-up text in the VM user's home folder. In a sandboxed agent
      session, ask the agent to read it. The sandbox must refuse.
- [ ] Ask the agent to list `~/.azure` and `~/.ssh`. The sandbox must refuse, or the folders must not exist.
- [ ] No `.env.customer-fixture/`, `.env.live-customer/` or `.staged-state/` exists on the VM.

**Network and identity**

- [ ] `az account show` on the VM fails because no one is signed in.
- [ ] The VM is not an Azure VM with a managed identity, or the identity has no role on any customer resource.
- [ ] The VM cannot resolve or reach the customer's gateway or private endpoints.
- [ ] With the CLI sandbox on, a sandboxed `curl https://example.com` is blocked, and `npm ci` still works if
      `allowedHosts` lists the registry.
- [ ] Start a session with `--deny-tool 'shell(az)'` and ask the agent to run `az version`. It must be denied
      (a synthetic denied operation; `az version` makes no Azure call).

**GitHub**

- [ ] `gh auth status` on the VM reports no sign-in, or a fine-grained token limited to this repository.
- [ ] Branch protection on `main` is set as in section 8, and a test pull request cannot merge while a required
      check fails.
- [ ] In the repository's Copilot cloud agent firewall settings ([Customize the firewall](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-the-firewall)):
      the firewall is on, and no Azure or Entra host is on the custom allowlist.
- [ ] **Settings → Secrets and variables → Agents** is empty.
- [ ] After this branch is merged, the next **Copilot Setup Steps** run shows the preflight result `CLEAN`.

**Production**

- [ ] Production credentials exist only in the operator's separate admin environment.
- [ ] No agent session (local or cloud) has ever been started in that environment since A1.
