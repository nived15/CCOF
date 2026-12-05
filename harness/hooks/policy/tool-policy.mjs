// Tool-call policy (agentic A2, ADR-0059). Runtime-independent: an adapter turns a runtime's hook payload into
// { toolName, toolArgs, cwd } and passes the context; this returns allow, ask or deny with a reason code.
import { allow, ask, combine, deny } from "./decision.mjs";
import { classifyPath } from "./path-policy.mjs";
import { evaluateShell, hostMatches } from "./shell-rules.mjs";

// Tool names of GitHub Copilot CLI 1.0.121-2 (from its tool list; the CLI documentation does not list them all).
// Any other name is unknown and escalated.
export const TOOLS = Object.freeze({
  bash: "shell", powershell: "shell",
  write_bash: "shell-input", write_powershell: "shell-input",
  read_bash: "shell-control", read_powershell: "shell-control", stop_bash: "shell-control", stop_powershell: "shell-control", list_bash: "shell-control", list_powershell: "shell-control",
  view: "read", grep: "search", glob: "search", lexical_code_search: "search", semantic_code_search: "search",
  create: "write", edit: "write", apply_patch: "write",
  web_fetch: "network", web_search: "network",
  task: "subagent", read_agent: "subagent", write_agent: "subagent", list_agents: "subagent", stop_agent: "subagent",
  sql: "internal", ask_user: "internal", store_memory: "internal", vote_memory: "internal", skill: "internal",
  fetch_copilot_cli_documentation: "internal", report_intent: "internal", tool_search_tool: "internal", task_complete: "internal",
  exit_plan_mode: "internal", update_todo: "internal",
});

export const toolCategory = (name) => TOOLS[name] ?? (/^[a-z0-9]+(-[a-z0-9]+)+-[a-z0-9_]+$/i.test(String(name)) ? "mcp" : "unknown");

const str = (v) => typeof v === "string" && v.length > 0;
const strList = (v) => (str(v) ? [v] : Array.isArray(v) && v.every(str) ? v : null);

// Paths named in an apply_patch input ("*** Add File: x", "*** Update File: x", "*** Delete File: x", "*** Move to: x").
export function patchPaths(text) {
  return [...String(text).matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)].map((m) => m[1].trim());
}

export function parseArgs(raw) {
  if (raw === undefined || raw === null) return { ok: true, args: {} };
  if (typeof raw === "string") {
    try { const v = JSON.parse(raw); return v && typeof v === "object" && !Array.isArray(v) ? { ok: true, args: v } : { ok: false }; } catch { return { ok: false }; }
  }
  return typeof raw === "object" && !Array.isArray(raw) ? { ok: true, args: raw } : { ok: false };
}

// ctx: { workspace, cwd, homes, env, platform, copilotHome, policy, task (validated or null), isolation: { ok } }
export function evaluateToolCall({ toolName, toolArgs }, ctx) {
  if (!str(toolName)) return { ...deny("MALFORMED_INPUT"), category: "unknown" };
  const category = toolCategory(toolName);
  const parsed = parseArgs(toolArgs);
  if (!parsed.ok) return { ...deny("MALFORMED_ARGS"), category };
  const a = parsed.args;
  const result = (d) => ({ ...d, category });
  if (category === "unknown") return result(ask("UNKNOWN_TOOL"));
  if (["internal", "shell-control", "subagent"].includes(category)) return result(allow());
  const needsTask = ["shell", "shell-input", "write", "network", "mcp"].includes(category);
  if (needsTask && !ctx.task) return result(deny("TASK_CONTEXT_MISSING"));
  if (needsTask && !ctx.isolation?.ok) return result(deny("ISOLATION_UNSAFE"));
  if (category === "mcp") return result(ask("MCP_TOOL"));
  if (category === "shell-input") return result(ask("SHELL_INPUT"));
  if (category === "shell") {
    if (!str(a.command)) return result(deny("MALFORMED_ARGS"));
    const cwd = classifyPath(ctx.cwd, "read", ctx, ctx.policy, ctx.task);
    if (cwd.decision !== "allow") return result(cwd.decision === "deny" ? cwd : deny("OUTSIDE_WORKSPACE"));
    return result(evaluateShell(a.command, toolName === "powershell" ? "powershell" : "bash", ctx));
  }
  if (category === "read") {
    if (!str(a.path)) return result(deny("MALFORMED_ARGS"));
    return result(classifyPath(a.path, "read", ctx, ctx.policy, ctx.task));
  }
  if (category === "search") {
    const roots = a.paths === undefined && a.path === undefined ? [ctx.cwd] : strList(a.paths ?? a.path);
    if (!roots) return result(deny("MALFORMED_ARGS"));
    return result(combine(roots.map((p) => classifyPath(p, "read", ctx, ctx.policy, ctx.task))));
  }
  if (category === "write") {
    const targets = toolName === "apply_patch" ? patchPaths(a.input ?? a.patch ?? "") : str(a.path) ? [a.path] : [];
    if (!targets.length) return result(deny("MALFORMED_ARGS"));
    return result(combine(targets.map((p) => classifyPath(p, "write", ctx, ctx.policy, ctx.task))));
  }
  if (category === "network") {
    if (ctx.task.network !== "docs") return result(deny("NETWORK_DISABLED"));
    if (toolName === "web_search") return result(str(a.query) ? allow() : deny("MALFORMED_ARGS"));
    let host;
    try { host = new URL(a.url).hostname; } catch { return result(deny("MALFORMED_ARGS")); }
    if (hostMatches(host, ctx.policy.deniedHosts)) return result(deny("DENIED_HOST"));
    return result(hostMatches(host, ctx.policy.docsHosts) ? allow() : ask("NETWORK"));
  }
  return result(ask("UNKNOWN_TOOL"));
}
