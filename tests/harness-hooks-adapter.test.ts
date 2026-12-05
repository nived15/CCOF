// Agentic A2 (ADR-0059, docs/harness/HOOKS.md): the Copilot hooks adapter and entry point. The hook file matches the
// documented schema; events are handled, correlated and recorded as safe metadata only; failures deny a tool call;
// a stdin that never closes cannot hang the hook. Real hook processes run from a copy in a temporary folder.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { EVENTS, handleEvent, readTrace, safeRecord, sessionKey, validateTask, type Deps, type Policy } from "../harness/hooks/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const policy = JSON.parse(readFileSync(path.join(root, "harness", "hooks", "policy.json"), "utf8")) as Policy;
const scratch = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "ccof-hooks-adapter-")));
after(() => rmSync(scratch, { recursive: true, force: true }));
const SECRET = `SYNTHETIC-SECRET-${randomUUID()}`;
const GOOD_TASK = { schemaVersion: 1, taskId: "a2-test", phase: "A2", baselineCommit: "c".repeat(40), approvedBy: "owner", approvedAt: "2026-12-05", writePaths: ["harness/evals/**"], approvedProtectedPaths: ["harness/evals/**"] };

// Events documented for the hooks "version 1" file: GitHub Copilot CLI 1.0.121-2 settings and the GitHub hooks reference.
const DOCUMENTED = ["sessionStart", "sessionEnd", "userPromptSubmitted", "userPromptTransformed", "preToolUse", "postToolUse", "postToolUseFailure", "agentStop", "subagentStart", "subagentStop", "errorOccurred", "preCompact", "permissionRequest", "notification", "preMcpToolCall"];
const ENTRY_KEYS = new Set(["type", "bash", "powershell", "command", "cwd", "env", "timeoutSec", "timeout", "matcher"]);
const STDIN_TIMEOUT_S = 3;

function deps(over: Partial<Deps> & { task?: object | null; isolation?: string; gitStatus?: Record<string, number>; porcelain?: string } = {}): Deps {
  const workspace = realpathSync.native(mkdtempSync(path.join(scratch, "ws-")));
  let clock = Date.parse("2026-12-05T10:00:00.000Z");
  const t = over.task === undefined ? GOOD_TASK : over.task;
  const v = t ? validateTask(t) : null;
  return {
    workspace, env: {}, homes: [path.join(scratch, "home")], platform: process.platform, copilotHome: null, fs: undefined as never, policy,
    loadTask: () => (v ? { ...v, state: v.ok ? "valid" : "invalid" } : { ok: false, state: "missing", task: null, problems: ["missing"] }),
    inspect: () => ({ result: over.isolation ?? "clean" }),
    git: (args) => {
      if (args[0] === "status") return { status: 0, stdout: over.porcelain ?? "" };
      if (args[0] === "diff") return { status: 0, stdout: "" };
      const code = over.gitStatus?.[args[0]] ?? 0;
      return { status: code, stdout: "" };
    },
    now: () => new Date((clock += 250)),
    ...over,
  } as Deps;
}
const payload = (sessionId: string, extra: object = {}) => JSON.stringify({ sessionId, timestamp: Date.now(), cwd: undefined, ...extra });

test("the hook file follows the documented schema and wires every handled event to the entry point", () => {
  const doc = JSON.parse(readFileSync(path.join(root, ".github", "hooks", "ccof-policy.json"), "utf8"));
  assert.equal(doc.version, 1);
  assert.deepEqual(Object.keys(doc).sort(), ["hooks", "version"]);
  assert.deepEqual(Object.keys(doc.hooks).sort(), [...EVENTS].sort());
  for (const [event, entries] of Object.entries(doc.hooks as Record<string, Record<string, unknown>[]>)) {
    assert.ok(DOCUMENTED.includes(event), `${event} is a documented event`);
    assert.equal(entries.length, 1, event);
    const e = entries[0];
    assert.deepEqual(Object.keys(e).filter((k) => !ENTRY_KEYS.has(k)), [], event);
    assert.equal(e.type, "command");
    assert.equal(e.bash, `node harness/hooks/copilot-hook.mjs ${event}`, event);
    assert.equal(e.powershell, e.bash, event);
    assert.ok(Number.isInteger(e.timeoutSec) && (e.timeoutSec as number) >= STDIN_TIMEOUT_S * 3 && (e.timeoutSec as number) <= 30, `${event} timeoutSec`);
  }
});

test("session start validates the task, baseline and isolation, creates a session ID and points to the instructions", async () => {
  const missing = deps({ task: null });
  const out = JSON.parse(await handleEvent("sessionStart", payload("s1", { source: "new", initialPrompt: SECRET }), missing));
  assert.match(out.additionalContext, /Task: none \(missing\)/);
  assert.match(out.additionalContext, /Blockers: TASK_CONTEXT_MISSING/);
  assert.match(out.additionalContext, /\.github\/copilot-instructions\.md and docs\/harness\/AGENTIC-HANDOFF\.md/);
  const rec = readTrace(missing.workspace, sessionKey("s1"))[0];
  assert.match(String(rec.sessionId), /^[0-9a-f-]{36}$/);
  assert.equal(rec.source, "new");
  const good = deps();
  const ok = JSON.parse(await handleEvent("sessionStart", payload("s2"), good));
  assert.doesNotMatch(ok.additionalContext, /Blockers/);
  assert.deepEqual(readTrace(good.workspace, sessionKey("s2"))[0].blockers, []);
  const behind = deps({ gitStatus: { "merge-base": 1 }, isolation: "unsafe", task: { ...GOOD_TASK, isolationException: { approvedBy: "owner", reason: "offline-only A2", date: "2026-12-05" } } });
  await handleEvent("sessionStart", payload("s3"), behind);
  assert.deepEqual(readTrace(behind.workspace, sessionKey("s3"))[0].blockers, ["BASELINE_NOT_ANCESTOR", "ISOLATION_EXCEPTION"]);
});

test("before a tool runs: deny and ask are returned in the documented shape; allow defers to the runtime's own permissions", async () => {
  const d = deps();
  const denyOut = JSON.parse(await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: JSON.stringify({ command: "git push" }) }), d));
  assert.deepEqual(Object.keys(denyOut).sort(), ["permissionDecision", "permissionDecisionReason"]);
  assert.equal(denyOut.permissionDecision, "deny");
  assert.match(denyOut.permissionDecisionReason, /CCOF GIT_PUSH/);
  const askOut = JSON.parse(await handleEvent("preToolUse", payload("s", { toolName: "mystery", toolArgs: {} }), d));
  assert.equal(askOut.permissionDecision, "ask");
  assert.equal(await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: { command: "npm test" } }), d), "");
  const trace = readTrace(d.workspace, sessionKey("s")).map((r) => [r.decision, r.enforcement]);
  assert.deepEqual(trace, [["deny", "returned-deny"], ["ask", "returned-ask"], ["allow", "deferred-to-runtime"]]);
  const unsafe = deps({ isolation: "unsafe" });
  assert.match(await handleEvent("preToolUse", payload("u", { toolName: "bash", toolArgs: { command: "npm test" } }), unsafe), /ISOLATION_UNSAFE/);
  const noTask = deps({ task: null });
  assert.match(await handleEvent("preToolUse", payload("n", { toolName: "create", toolArgs: { path: "harness/evals/x" } }), noTask), /TASK_CONTEXT_MISSING/);
});

test("invalid JSON, a missing session ID or tool name is refused before a tool runs and ignored elsewhere", async () => {
  const d = deps();
  for (const raw of ["{not json", "", "[]", JSON.stringify({ toolName: "bash", toolArgs: {} }), null]) {
    const out = await handleEvent("preToolUse", raw, d);
    assert.equal(JSON.parse(out).permissionDecision, "deny", String(raw));
    assert.match(out, /MALFORMED_INPUT/);
  }
  assert.match(await handleEvent("preToolUse", payload("s", { toolArgs: {} }), d), /MALFORMED_INPUT/);
  assert.match(await handleEvent("preToolUse", payload("s", { toolName: "edit", toolArgs: "{oops" }), d), /MALFORMED_ARGS/);
  assert.equal(await handleEvent("postToolUse", "{not json", d), "");
});

test("events are correlated by session: one CCOF session ID per runtime session, unique event IDs, decision and duration on the result", async () => {
  const d = deps();
  const args = JSON.stringify({ command: "npm test" });
  await handleEvent("sessionStart", payload("A"), d);
  await handleEvent("preToolUse", payload("A", { toolName: "powershell", toolArgs: args }), d);
  await handleEvent("postToolUse", payload("A", { toolName: "powershell", toolArgs: args, toolResult: { resultType: "success", textResultForLlm: SECRET } }), d);
  await handleEvent("preToolUse", payload("B", { toolName: "view", toolArgs: { path: "README.md" } }), d);
  const a = readTrace(d.workspace, sessionKey("A"));
  const b = readTrace(d.workspace, sessionKey("B"));
  assert.equal(new Set(a.map((r) => r.sessionId)).size, 1);
  assert.notEqual(a[0].sessionId, b[0].sessionId);
  assert.equal(new Set([...a, ...b].map((r) => r.eventId)).size, a.length + b.length);
  const post = a.find((r) => r.event === "postToolUse")!;
  assert.deepEqual([post.toolCategory, post.decision, post.reasonCode, post.resultCategory, post.durationMs], ["shell", "allow", "OK_TEST", "success", 250]);
  assert.deepEqual(post.checks, ["npm-test"]);
});

test("unsupported events are recorded as unsupported and answered with nothing", async () => {
  const d = deps();
  for (const event of ["notification", "preCompact", "permissionRequest", "userPromptTransformed", "PreToolUse", "", "rm -rf"]) {
    assert.equal(await handleEvent(event, payload("s"), d), "", event);
  }
  assert.deepEqual([...new Set(readTrace(d.workspace, sessionKey("s")).map((r) => r.event))], ["unsupported"]);
});

test("subagent, error and turn events keep metadata only", async () => {
  const d = deps();
  await handleEvent("subagentStart", payload("s", { agentId: SECRET, agentType: "explore", parentAgentId: "p1" }), d);
  await handleEvent("subagentStop", payload("s", { agentId: SECRET, agentType: `bad type ${SECRET}` }), d);
  await handleEvent("errorOccurred", payload("s", { error: { message: SECRET, name: "Error", stack: SECRET }, errorContext: "tool_execution", recoverable: true }), d);
  await handleEvent("agentStop", payload("s", { transcript: SECRET }), d);
  await handleEvent("userPromptSubmitted", payload("s", { prompt: SECRET }), d);
  const t = readTrace(d.workspace, sessionKey("s"));
  assert.deepEqual(t.map((r) => r.event), ["subagentStart", "subagentStop", "errorOccurred", "agentStop", "userPromptSubmitted"]);
  assert.equal(t[0].agentType, "explore");
  assert.match(String(t[0].agentKey), /^[0-9a-f]{16}$/);
  assert.equal(t[1].agentType, "unknown");
  assert.deepEqual([t[2].errorContext, t[2].recoverable], ["tool_execution", true]);
});

test("session end records outcome, changed files, check results and blockers, and never marks a phase complete", async () => {
  const d = deps({ porcelain: [" M harness/evals/a.txt", "?? harness/evals/new.mjs", "?? docs/new.md", "?? .env.agent/trace/x.jsonl", `?? notes ${SECRET}.txt`].join("\0") + "\0" });
  const ok = JSON.stringify({ command: "npm test" });
  const bad = JSON.stringify({ command: "node --test tests/x.test.ts" });
  await handleEvent("sessionStart", payload("s"), d);
  await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: ok }), d);
  await handleEvent("postToolUse", payload("s", { toolName: "powershell", toolArgs: ok, toolResult: { resultType: "success" } }), d);
  await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: bad }), d);
  await handleEvent("postToolUseFailure", payload("s", { toolName: "powershell", toolArgs: bad, error: SECRET }), d);
  await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: JSON.stringify({ command: "git push" }) }), d);
  assert.equal(await handleEvent("sessionEnd", payload("s", { reason: "complete" }), d), "");
  const end = readTrace(d.workspace, sessionKey("s")).at(-1)!;
  assert.equal(end.reason, "complete");
  assert.deepEqual(end.changedFiles, ["harness/evals/a.txt", "harness/evals/new.mjs"]);
  assert.equal(end.changedFilesOmitted, 3);
  assert.deepEqual(end.checkResults, { "npm-test": { success: 1 }, "node-test": { failure: 1 } });
  assert.deepEqual([end.deniedCount, end.allowedCount], [1, 2]);
  assert.deepEqual(end.blockers, ["DENIED_CALLS", "CHECK_FAILURES"]);
  assert.equal(end.phaseState, "unchanged-by-hook");
});

test("no prompt, command, argument, output, error message or secret reaches the trace", async () => {
  const d = deps({ porcelain: `?? ${SECRET}.txt\0` });
  const sec = { command: `git commit -m "${SECRET}"; echo ${SECRET} > harness/evals/x` };
  await handleEvent("sessionStart", payload("s", { initialPrompt: SECRET, cwd: `C:/${SECRET}` }), d);
  await handleEvent("userPromptSubmitted", payload("s", { prompt: `token ${SECRET}` }), d);
  await handleEvent("preToolUse", payload("s", { toolName: "powershell", toolArgs: JSON.stringify(sec) }), d);
  await handleEvent("postToolUse", payload("s", { toolName: "powershell", toolArgs: JSON.stringify(sec), toolResult: { resultType: SECRET, textResultForLlm: SECRET } }), d);
  await handleEvent("errorOccurred", payload("s", { error: { message: SECRET }, errorContext: SECRET }), d);
  await handleEvent("sessionEnd", payload("s", { reason: SECRET }), d);
  const dir = path.join(d.workspace, ".env.agent", "trace");
  const all = readdirSync(dir).map((f) => readFileSync(path.join(dir, f), "utf8")).join("\n");
  assert.ok(!all.includes(SECRET), "the synthetic secret reached the trace");
  assert.ok(!all.includes("git commit") && !all.includes("echo "), "a command reached the trace");
  assert.deepEqual(safeRecord({ event: "x", prompt: SECRET, command: "git push", reasonCode: "has space", durationMs: -1, changedFiles: ["../x"] }), { event: "x" });
});

// A copy of the hook files in a temporary folder, so real hook processes write only there.
function hookTree(task: object | null) {
  const ws = realpathSync.native(mkdtempSync(path.join(scratch, "tree-")));
  cpSync(path.join(root, "harness", "hooks"), path.join(ws, "harness", "hooks"), { recursive: true });
  mkdirSync(path.join(ws, "harness", "isolation"), { recursive: true });
  cpSync(path.join(root, "harness", "isolation", "preflight.mjs"), path.join(ws, "harness", "isolation", "preflight.mjs"));
  cpSync(path.join(root, "harness", "classify-change.mjs"), path.join(ws, "harness", "classify-change.mjs"));
  if (task) { mkdirSync(path.join(ws, ".env.agent"), { recursive: true }); writeFileSync(path.join(ws, ".env.agent", "task.json"), JSON.stringify(task)); }
  const home = path.join(ws, "..", `${path.basename(ws)}-home`);
  mkdirSync(home, { recursive: true });
  const keep = Object.fromEntries(Object.entries(process.env).filter(([k]) => ["SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "COMSPEC"].includes(k.toUpperCase())));
  return { ws, env: { ...keep, HOME: home, USERPROFILE: home, LOCALAPPDATA: path.join(home, "l"), APPDATA: path.join(home, "r") } as Record<string, string> };
}
const runHook = (tree: { ws: string; env: Record<string, string> }, event: string, input: string) =>
  spawnSync(process.execPath, [path.join(tree.ws, "harness", "hooks", "copilot-hook.mjs"), event], { cwd: tree.ws, env: tree.env, input, encoding: "utf8", timeout: 20000 });

test("a real hook process denies a forbidden call, stays silent on an allowed one and writes its trace in its own workspace", () => {
  const tree = hookTree(GOOD_TASK);
  const denied = runHook(tree, "preToolUse", payload("p", { toolName: "powershell", toolArgs: JSON.stringify({ command: "Write-Output -Apply" }) }));
  assert.equal(denied.status, 0);
  assert.deepEqual(JSON.parse(denied.stdout).permissionDecision, "deny");
  const allowed = runHook(tree, "preToolUse", payload("p", { toolName: "view", toolArgs: JSON.stringify({ path: "harness/hooks/policy.json" }) }));
  assert.deepEqual([allowed.status, allowed.stdout], [0, ""]);
  assert.equal(readTrace(tree.ws, sessionKey("p")).length, 2);
});

test("when the hook process itself fails, a tool call is denied and other events carry on", () => {
  const tree = hookTree(GOOD_TASK);
  writeFileSync(path.join(tree.ws, "harness", "hooks", "policy.json"), "{ broken");
  const pre = runHook(tree, "preToolUse", payload("f", { toolName: "view", toolArgs: { path: "README.md" } }));
  assert.equal(pre.status, 0);
  assert.equal(JSON.parse(pre.stdout).permissionDecision, "deny");
  assert.match(pre.stdout, /HOOK_ERROR/);
  const end = runHook(tree, "sessionEnd", payload("f"));
  assert.deepEqual([end.status, end.stdout], [0, ""]);
});

test("a stdin that never closes cannot hang the hook: it denies within its own budget, well inside timeoutSec", async () => {
  const tree = hookTree(GOOD_TASK);
  const started = Date.now();
  const child = spawn(process.execPath, [path.join(tree.ws, "harness", "hooks", "copilot-hook.mjs"), "preToolUse"], { cwd: tree.ws, env: tree.env });
  let out = "";
  child.stdout.on("data", (c) => (out += c));
  child.stdin.write('{"sessionId":"t","toolName":"bash"');
  const code = await new Promise<number | null>((resolve) => { const kill = setTimeout(() => child.kill(), 15000); child.on("exit", (c) => { clearTimeout(kill); resolve(c); }); });
  const seconds = (Date.now() - started) / 1000;
  assert.equal(code, 0);
  assert.match(out, /"permissionDecision":"deny".*MALFORMED_INPUT/);
  assert.ok(seconds < 10, `took ${seconds}s`);
  const timeouts = Object.values(JSON.parse(readFileSync(path.join(root, ".github", "hooks", "ccof-policy.json"), "utf8")).hooks as { timeoutSec: number }[][]).map((e) => e[0].timeoutSec);
  assert.ok(Math.min(...timeouts) > seconds, "every configured timeout is longer than the hook's own worst case");
});
