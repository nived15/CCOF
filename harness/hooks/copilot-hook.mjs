#!/usr/bin/env node
// Entry point for the CCOF Copilot hooks (agentic A2, ADR-0059, docs/harness/HOOKS.md). The runtime starts it once
// per event, as configured in .github/hooks/ccof-policy.json, with the event as JSON on stdin:
//
//   node harness/hooks/copilot-hook.mjs <event>     # sessionStart, preToolUse, postToolUse, ...
//   node harness/hooks/copilot-hook.mjs check       # owner troubleshooting: task, baseline and isolation state
//
// It always exits 0. A preToolUse decision is printed as JSON. If anything fails in a preToolUse hook, it prints a
// deny, so the call is refused (the runtime also denies on a crash). A runtime TIMEOUT lets the call run: GitHub
// documents hook timeouts as fail-open, so these hooks are a guard rail, not the isolation boundary (ADR-0058).
import { buildContext, contextText, defaultDeps, handleEvent, readStdin } from "./adapter-copilot.mjs";
import { message } from "./policy/decision.mjs";

const STDIN_TIMEOUT_MS = 3000;
const event = process.argv[2] ?? "";

async function main() {
  if (event === "check") {
    const deps = defaultDeps();
    const ctx = buildContext(deps);
    const state = { taskState: ctx.taskState, taskId: ctx.task?.taskId, baseline: ctx.task ? "not-checked" : "missing", isolation: ctx.isolation.result, isolationException: ctx.isolation.exception, blockers: [] };
    if (!ctx.task) state.blockers.push("TASK_CONTEXT_MISSING");
    if (ctx.isolation.result !== "clean") state.blockers.push(ctx.isolation.exception ? "ISOLATION_EXCEPTION" : "ISOLATION_UNSAFE");
    console.log(contextText(state));
    return;
  }
  const raw = await readStdin(process.stdin, STDIN_TIMEOUT_MS);
  const out = await handleEvent(event, raw, defaultDeps());
  if (out) process.stdout.write(`${out}\n`);
}

try {
  await main();
} catch {
  if (event === "preToolUse") process.stdout.write(`${JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: message("HOOK_ERROR") })}\n`);
}
process.exitCode = 0;
