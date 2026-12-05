// Decisions, reason codes and the fixed messages shown to the agent (agentic A2, ADR-0059).
// Messages never echo the tool's arguments, so a secret in a command is never repeated back.

export const ORDER = { allow: 0, ask: 1, deny: 2 };

export const REASONS = Object.freeze({
  OK: "Allowed by the CCOF policy.",
  OK_TEST: "A known offline check.",
  SANDBOX_ATTESTED: "Allowed because the owner attested that the OS sandbox is on.",
  COPILOT_SESSION_STATE: "Copilot's own session folder.",
  TASK_CONTEXT_MISSING: "No valid task context (.env.agent/task.json). The owner must approve a task scope first.",
  ISOLATION_UNSAFE: "The isolation preflight is not clean and no owner exception is recorded (hard rule 9).",
  MALFORMED_INPUT: "The hook input was not valid JSON with a session ID and a tool name.",
  MALFORMED_ARGS: "The tool arguments are missing or have the wrong shape.",
  UNKNOWN_TOOL: "An unknown tool. Ask the owner.",
  MCP_TOOL: "An MCP or extension tool. Ask the owner.",
  SHELL_MALFORMED: "The shell command could not be parsed safely.",
  SHELL_INPUT: "Input to a running shell cannot be inspected.",
  SHELL_UNLISTED: "A shell command outside the offline allow-list. Ask the owner, or run with the OS sandbox on.",
  NESTING_TOO_DEEP: "Too many nested shells or substitutions to inspect.",
  INDIRECT_UNINSPECTABLE: "The command runs code that cannot be inspected (a variable, encoded or generated command).",
  INDIRECT_EXECUTION: "The command runs inline code or another program indirectly. Ask the owner.",
  ENCODED_COMMAND: "Encoded PowerShell commands are refused.",
  HEREDOC: "A here-document can feed commands to a shell. Ask the owner.",
  APPLY_FLAG: "-Apply and -MakeCurrent are for the production operator only (hard rule 1).",
  OPERATOR_SCRIPT: "Deployment and live scripts are run by the production operator only (ADR-0058).",
  PRODUCTION_DEPLOY: "Deployment commands are for the production operator only.",
  AZURE_WRITE: "Azure writes are refused (hard rule 1).",
  ENTRA_WRITE: "Entra and role writes are refused (hard rule 1).",
  AZURE_OPERATOR_ONLY: "Azure commands are written for the operator to run; the agent has no Azure access (ADR-0058).",
  CREDENTIAL_SIGNIN: "Signing in to Azure, Entra or GitHub from the agent is refused.",
  PAID_INFERENCE: "Paid CCOF or model calls are refused (hard rule 2).",
  LIVE_TEST_ACTIVATION: "Turning on live CCOF tests is refused (hard rule 2).",
  ENV_OVERRIDE: "Setting variables that change how git, Node.js, npm or the shell run (GIT_*, NODE_OPTIONS, PATH, ...) is refused.",
  GOLDEN_UPDATE: "Golden updates need the owner's approval and a reason (hard rule 4).",
  GIT_PUSH: "Pushing is for the owner (hard rule 7).",
  GIT_MERGE: "Merging is for the owner (hard rule 7).",
  GIT_CONFIG_WRITE: "Changing git configuration or remotes is refused.",
  GIT_CONFIG_OVERRIDE: "Overriding hooks, aliases, credentials or commands through git -c is refused.",
  GIT_RISKY: "A git operation that rewrites or discards work. Ask the owner.",
  GIT_NOT_APPROVED: "A git command outside the task's approved list.",
  GITHUB_WRITE: "Changing anything on GitHub is for the owner.",
  GITHUB_READ: "GitHub access from the agent. Ask the owner.",
  NETWORK: "Network access. Ask the owner.",
  NETWORK_DISABLED: "Network access is off for this task.",
  DENIED_HOST: "A CCOF, Azure, Entra or model endpoint. Refused.",
  DEPENDENCY_CHANGE: "Installing or changing packages needs the owner's approval (rule 8).",
  PROTECTED_PATH: "A protected harness, policy, workflow, manifest or golden file.",
  GENERATED_OUTPUT: "Generated output is rebuilt from its source, never edited (hard rule 6).",
  RATE_CARD: "Rate-card changes must close the old entry and add a new one (hard rule 5). Ask the owner.",
  OUT_OF_SCOPE_WRITE: "A write outside the task's approved paths.",
  OUTSIDE_WORKSPACE: "A path outside the repository workspace.",
  CREDENTIAL_PATH: "A credential or sign-in location. Refused.",
  CUSTOMER_DATA: "Customer data and secrets stay out of the agent's reach (hard rule 3).",
  UNRESOLVED_PATH: "A path that cannot be resolved before it runs.",
  ADS_PATH: "Alternate data stream paths are refused.",
  LINK_CREATE: "Creating links can bypass path checks. Refused.",
  HARDLINK: "A file with several hard links. Ask the owner.",
  REGISTRY: "Registry and other provider paths are refused.",
  HOOK_ERROR: "The CCOF hook failed, so the call is refused.",
});

export const decide = (decision, reasonCode, extra = {}) => ({ decision, reasonCode, ...extra });
export const allow = (reasonCode = "OK", extra) => decide("allow", reasonCode, extra);
export const ask = (reasonCode, extra) => decide("ask", reasonCode, extra);
export const deny = (reasonCode, extra) => decide("deny", reasonCode, extra);

// The strongest decision wins (deny over ask over allow); the first reason of that strength is kept, except that a
// specific allow reason (for example SANDBOX_ATTESTED) replaces the generic OK. Check kinds from allowed parts are
// collected for the trace.
export function combine(decisions) {
  let best = allow();
  const checks = new Set();
  for (const d of decisions) {
    for (const c of d.checks ?? []) checks.add(c);
    const stronger = ORDER[d.decision] > ORDER[best.decision];
    const moreSpecific = d.decision === best.decision && best.reasonCode === "OK" && d.reasonCode !== "OK";
    if (stronger || moreSpecific) best = d;
  }
  return { decision: best.decision, reasonCode: best.reasonCode, checks: [...checks] };
}

export function message(reasonCode) {
  return `${REASONS[reasonCode] ?? "Refused by the CCOF policy."} (CCOF ${reasonCode}; see docs/harness/HOOKS.md)`;
}
