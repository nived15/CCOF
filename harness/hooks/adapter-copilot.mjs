// Adapter for the GitHub Copilot hooks "version 1" schema (.github/hooks/*.json, camelCase events and fields), as
// documented for GitHub Copilot CLI 1.0.121-2 and in the GitHub hooks reference (agentic A2, ADR-0059). The policy in
// ./policy/ is runtime-independent; this file maps payloads to it and maps decisions back.
//
// Decisions: deny and ask are returned as { permissionDecision, permissionDecisionReason }. Allow returns nothing, so
// the runtime's own permission prompts and rules still apply. The hook never approves a call by itself.
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectEnvironment } from "../isolation/preflight.mjs";
import { message } from "./policy/decision.mjs";
import { defaultPathFs, matchesGlob } from "./policy/path-policy.mjs";
import { loadTask } from "./policy/task-context.mjs";
import { evaluateToolCall, toolCategory } from "./policy/tool-policy.mjs";
import { appendTrace, ccofSessionId, hashKey, readTrace, sessionKey } from "./trace.mjs";

export const RUNTIME = "copilot-hooks-v1";
export const EVENTS = Object.freeze(["sessionStart", "userPromptSubmitted", "preToolUse", "postToolUse", "postToolUseFailure", "agentStop", "subagentStart", "subagentStop", "errorOccurred", "sessionEnd"]);
const SOURCES = ["startup", "resume", "new"];
const END_REASONS = ["complete", "error", "abort", "timeout", "user_exit"];
const ERROR_CONTEXTS = ["model_call", "tool_execution", "system", "user_input"];
const RESULTS = ["success", "failure", "denied", "rejected"];
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;

export function defaultDeps() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const workspace = realpathSync.native(path.resolve(here, "..", ".."));
  const env = process.env;
  const homes = [...new Set([env.HOME, process.platform === "win32" ? env.USERPROFILE : undefined, os.homedir()].filter((h) => h && path.isAbsolute(h)))];
  return {
    workspace, env, homes, platform: process.platform,
    copilotHome: env.COPILOT_HOME && path.isAbsolute(env.COPILOT_HOME) ? env.COPILOT_HOME : homes[0] ? path.join(homes[0], ".copilot") : null,
    fs: defaultPathFs,
    policy: JSON.parse(readFileSync(path.join(here, "policy.json"), "utf8")),
    loadTask: () => loadTask(workspace),
    inspect: () => inspectEnvironment({ env, platform: process.platform }),
    git: (args) => {
      const r = spawnSync("git", args, { cwd: workspace, encoding: "utf8", timeout: 3000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
      return { status: r.error ? null : r.status, stdout: r.stdout ?? "" };
    },
    now: () => new Date(),
  };
}

export function buildContext(deps, cwd) {
  const t = deps.loadTask();
  const iso = deps.inspect();
  const exception = Boolean(t.ok && t.task.isolationException);
  return {
    workspace: deps.workspace, cwd: typeof cwd === "string" && path.isAbsolute(cwd) ? cwd : deps.workspace,
    homes: deps.homes, env: deps.env, platform: deps.platform, copilotHome: deps.copilotHome, fs: deps.fs, policy: deps.policy,
    task: t.ok ? t.task : null, taskState: t.state,
    isolation: { ok: iso.result === "clean" || exception, result: iso.result, exception },
  };
}

function checkBaseline(git, sha) {
  if (git(["rev-parse", "--verify", "--quiet", `${sha}^{commit}`]).status !== 0) return "unknown-commit";
  const r = git(["merge-base", "--is-ancestor", sha, "HEAD"]);
  return r.status === 0 ? "ok" : r.status === 1 ? "not-ancestor" : "error";
}

// Changed files from git. Tracked files are listed; an untracked file is listed only inside the task's approved write
// paths, because an arbitrary new file name could carry sensitive text. The rest are only counted.
function changedFiles(git, baseline, task, platform) {
  const listed = new Set();
  let omitted = 0;
  const status = git(["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  if (status.status === 0) {
    for (const e of status.stdout.split("\0")) {
      if (e.length <= 3) continue;
      const name = e.slice(3);
      if (e.startsWith("??") && !(task && matchesGlob(name, task.writePaths, platform === "win32"))) omitted++;
      else listed.add(name);
    }
  }
  if (baseline) {
    const diff = git(["diff", "--name-only", "-z", `${baseline}...HEAD`]);
    if (diff.status === 0) for (const n of diff.stdout.split("\0")) if (n) listed.add(n);
  }
  return { names: [...listed].sort(), omitted };
}

const pick = (value, allowed, fallback = "other") => (allowed.includes(value) ? value : fallback);
const deny = (code) => JSON.stringify({ permissionDecision: "deny", permissionDecisionReason: message(code) });

export function contextText(state) {
  const lines = [
    `CCOF hooks are on (${RUNTIME}). Task: ${state.taskId ?? "none"} (${state.taskState}); baseline: ${state.baseline}; isolation: ${state.isolation}${state.isolationException ? " (owner exception recorded)" : ""}.`,
    "Read .github/copilot-instructions.md and docs/harness/AGENTIC-HANDOFF.md first. The hook policy is in docs/harness/HOOKS.md.",
  ];
  if (state.blockers.length) lines.push(`Blockers: ${state.blockers.join(", ")}. Stop and tell the owner before writing anything.`);
  return lines.join("\n");
}

// Handles one hook event. Returns the text to print on stdout ("" for none).
export async function handleEvent(event, raw, deps) {
  let payload = null;
  try { payload = raw ? JSON.parse(raw) : null; } catch { payload = null; }
  const runtimeId = typeof payload?.sessionId === "string" && payload.sessionId ? payload.sessionId : null;
  const key = sessionKey(runtimeId);
  const now = deps.now();
  const base = { ts: now.toISOString(), eventId: randomUUID(), runtime: RUNTIME };
  const record = (r) => appendTrace(deps.workspace, key, { ...base, sessionId: ccofSessionId(deps.workspace, key) ?? undefined, ...r });
  if (!EVENTS.includes(event)) { record({ event: "unsupported" }); return ""; }
  if (!payload || typeof payload !== "object" || !runtimeId) {
    record({ event, reasonCode: "MALFORMED_INPUT" });
    return event === "preToolUse" ? deny("MALFORMED_INPUT") : "";
  }
  if (event === "sessionStart") {
    const ctx = buildContext(deps, payload.cwd);
    const baseline = ctx.task ? checkBaseline(deps.git, ctx.task.baselineCommit) : "missing";
    const blockers = [];
    if (!ctx.task) blockers.push("TASK_CONTEXT_MISSING");
    if (ctx.task && baseline !== "ok") blockers.push(`BASELINE_${baseline.toUpperCase().replace(/-/g, "_")}`);
    if (ctx.isolation.result !== "clean") blockers.push(ctx.isolation.exception ? "ISOLATION_EXCEPTION" : "ISOLATION_UNSAFE");
    const state = { taskState: ctx.taskState, taskId: ctx.task?.taskId, baseline, isolation: ctx.isolation.result, isolationException: ctx.isolation.exception, blockers };
    record({ event, source: pick(payload.source, SOURCES), phase: ctx.task?.phase, baselineCommit: ctx.task?.baselineCommit, ...state });
    return JSON.stringify({ additionalContext: contextText(state) });
  }
  if (event === "preToolUse") {
    const ctx = buildContext(deps, payload.cwd);
    const d = evaluateToolCall({ toolName: payload.toolName, toolArgs: payload.toolArgs }, ctx);
    record({
      event, toolCategory: d.category, decision: d.decision, reasonCode: d.reasonCode, checks: d.checks,
      callKey: hashKey(runtimeId, payload.toolName, typeof payload.toolArgs === "string" ? payload.toolArgs : JSON.stringify(payload.toolArgs ?? null)).slice(0, 16),
      enforcement: d.decision === "allow" ? "deferred-to-runtime" : `returned-${d.decision}`,
      agentType: CODE.test(payload.agentType ?? "") ? payload.agentType : undefined,
    });
    return d.decision === "allow" ? "" : JSON.stringify({ permissionDecision: d.decision, permissionDecisionReason: message(d.reasonCode) });
  }
  if (event === "postToolUse" || event === "postToolUseFailure") {
    const callKey = hashKey(runtimeId, payload.toolName, typeof payload.toolArgs === "string" ? payload.toolArgs : JSON.stringify(payload.toolArgs ?? null)).slice(0, 16);
    const trace = readTrace(deps.workspace, key);
    const pre = [...trace].reverse().find((r) => r.event === "preToolUse" && r.callKey === callKey);
    const result = event === "postToolUseFailure" ? "failure" : pick(payload.toolResult?.resultType, RESULTS, "success");
    record({
      event, toolCategory: toolCategory(payload.toolName), decision: pre?.decision ?? "unknown", reasonCode: pre?.reasonCode ?? "NOT_SEEN",
      resultCategory: result, checks: pre?.checks, callKey,
      durationMs: pre?.ts ? Math.max(0, now.getTime() - Date.parse(pre.ts)) : undefined,
    });
    return "";
  }
  if (event === "subagentStart" || event === "subagentStop") {
    record({
      event, agentType: CODE.test(payload.agentType ?? "") ? payload.agentType : "unknown",
      agentKey: payload.agentId ? hashKey("agent", payload.agentId).slice(0, 16) : undefined,
      parentAgentKey: payload.parentAgentId ? hashKey("agent", payload.parentAgentId).slice(0, 16) : undefined,
    });
    return "";
  }
  if (event === "errorOccurred") {
    record({ event, errorContext: pick(payload.errorContext, ERROR_CONTEXTS), recoverable: typeof payload.recoverable === "boolean" ? payload.recoverable : undefined });
    return "";
  }
  if (event === "sessionEnd") {
    const trace = readTrace(deps.workspace, key);
    const start = trace.find((r) => r.event === "sessionStart");
    const pres = trace.filter((r) => r.event === "preToolUse");
    const checkResults = {};
    for (const r of trace.filter((x) => x.event === "postToolUse" || x.event === "postToolUseFailure")) {
      for (const c of r.checks ?? []) { checkResults[c] ??= {}; checkResults[c][r.resultCategory] = (checkResults[c][r.resultCategory] ?? 0) + 1; }
    }
    const changed = changedFiles(deps.git, start?.baseline === "ok" ? start.baselineCommit : null, deps.loadTask().task, deps.platform);
    const safe = changed.names.filter((f) => /^(?!\.env)(?!.*\.\.)[A-Za-z0-9_.@+\-/]{1,200}$/.test(f));
    const blockers = [...(start?.blockers ?? ["SESSION_START_NOT_SEEN"])];
    if (pres.some((r) => r.decision === "deny")) blockers.push("DENIED_CALLS");
    if (Object.values(checkResults).some((r) => r.failure)) blockers.push("CHECK_FAILURES");
    record({
      event, reason: pick(payload.reason, END_REASONS), taskId: start?.taskId, phase: start?.phase,
      deniedCount: pres.filter((r) => r.decision === "deny").length, askedCount: pres.filter((r) => r.decision === "ask").length,
      allowedCount: pres.filter((r) => r.decision === "allow").length, checkResults,
      changedFiles: safe.slice(0, 200), changedFilesOmitted: changed.omitted + changed.names.length - Math.min(safe.length, 200), blockers, phaseState: "unchanged-by-hook",
    });
    return "";
  }
  record({ event, agentType: CODE.test(payload.agentType ?? "") ? payload.agentType : undefined });
  return "";
}

// Reads all of stdin, or resolves null if it is not closed in time (a hung runtime must not hang the hook).
export function readStdin(stream, timeoutMs) {
  return new Promise((resolve) => {
    const chunks = [];
    const timer = setTimeout(() => { stream.pause(); stream.destroy?.(); resolve(null); }, timeoutMs);
    stream.on("data", (c) => chunks.push(c));
    stream.on("end", () => { clearTimeout(timer); resolve(Buffer.concat(chunks).toString("utf8")); });
    stream.on("error", () => { clearTimeout(timer); resolve(null); });
  });
}
