// Agentic A2 (ADR-0059, docs/harness/HOOKS.md): canonical path checks (traversal, junctions, case, trailing dots,
// alternate data streams, hard links), protected and generated files, credential and customer locations, and the
// tool-level policy (allowed, denied, unknown, malformed, missing task, isolation). Synthetic folders only.
import assert from "node:assert/strict";
import { linkSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { classifyPath, evaluateToolCall, patchPaths, toolCategory, validateTask, type Context, type Policy, type Task } from "../harness/hooks/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const policy = JSON.parse(readFileSync(path.join(root, "harness", "hooks", "policy.json"), "utf8")) as Policy;
const scratch = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "ccof-hooks-policy-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

const ws = path.join(scratch, "ws");
const home = path.join(scratch, "home");
const outside = path.join(scratch, "outside");
const put = (file: string, text = "synthetic") => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };
put(path.join(ws, "harness", "tiers.json"));
put(path.join(ws, "harness", "hooks", "policy.json"));
put(path.join(ws, "harness", "evals", "a.txt"));
put(path.join(ws, "config", "rate-card.json"));
put(path.join(ws, "README.md"));
put(path.join(outside, "x.txt"));
put(path.join(home, ".azure", "msal_token_cache.json"));
put(path.join(home, ".copilot", "session-state", "s1", "plan.md"));
symlinkSync(outside, path.join(ws, "harness", "evals", "to-outside"), "junction");
symlinkSync(path.join(ws, "harness", "hooks"), path.join(ws, "harness", "evals", "to-hooks"), "junction");
linkSync(path.join(ws, "harness", "tiers.json"), path.join(ws, "harness", "evals", "hard.txt"));

const task: Task = validateTask({ schemaVersion: 1, taskId: "t", phase: "A2", baselineCommit: "a".repeat(40), approvedBy: "owner", approvedAt: "2026-12-05", writePaths: ["harness/evals/**", "config/**", "docs/**"], approvedProtectedPaths: ["harness/evals/**"] }).task!;
const ctx = (over: Partial<Context> = {}): Context => ({
  workspace: ws, cwd: ws, homes: [home], env: { LOCALAPPDATA: path.join(home, "local") }, platform: process.platform,
  copilotHome: path.join(home, ".copilot"), policy, task, isolation: { ok: true }, ...over,
});
const write = (p: string, c = ctx()) => { const v = classifyPath(p, "write", c, policy, c.task); return `${v.decision}:${v.reasonCode}`; };
const read = (p: string, c = ctx()) => { const v = classifyPath(p, "read", c, policy, c.task); return `${v.decision}:${v.reasonCode}`; };
const tool = (toolName: unknown, toolArgs: unknown, c = ctx()) => { const v = evaluateToolCall({ toolName, toolArgs }, c); return `${v.decision}:${v.reasonCode}`; };

test("A5 (ADR-0062): agent profiles, skills and the agent harness are protected unless the task approves them", () => {
  const open = { ...task, writePaths: [".github/**", "harness/**"], approvedProtectedPaths: [] };
  for (const p of [".github/agents/ccof-reviewer.agent.md", ".github/skills/ccof-release-assessment/SKILL.md", "harness/agents/routing.mjs"]) {
    assert.equal(write(p, ctx({ task: open })), "deny:PROTECTED_PATH", p);
    assert.equal(write(p, ctx({ task: { ...open, approvedProtectedPaths: [".github/agents/**", ".github/skills/**", "harness/agents/**"] } })), "allow:OK", p);
  }
});

test("traversal, absolute paths and junctions are judged by where they really point", () => {
  assert.equal(write("harness/evals/a.txt"), "allow:OK");
  // A3 (ADR-0060): grader assets are protected unless the owner approves them in the task file.
  assert.equal(write("harness/evals/a.txt", ctx({ task: { ...task, approvedProtectedPaths: [] } })), "deny:PROTECTED_PATH");
  assert.equal(write("harness/evals/../../../outside/x.txt"), "deny:OUTSIDE_WORKSPACE");
  assert.equal(write(path.join(outside, "x.txt")), "deny:OUTSIDE_WORKSPACE");
  assert.equal(write("harness/evals/to-outside/x.txt"), "deny:OUTSIDE_WORKSPACE");
  assert.equal(write("harness/evals/to-hooks/policy.json"), "deny:PROTECTED_PATH");
  assert.equal(write("harness/evals/to-hooks/new-file.mjs"), "deny:PROTECTED_PATH");
  assert.equal(read("harness/evals/to-outside/x.txt"), "ask:OUTSIDE_WORKSPACE");
  assert.equal(write("harness/evals/sub/../../tiers.json"), "deny:PROTECTED_PATH");
  assert.equal(write(path.join(ws, "harness", "evals", "new.txt")), "allow:OK");
});

test("Windows spellings cannot dodge a protected path: case, trailing dots and spaces, alternate data streams", { skip: process.platform !== "win32" ? "Windows path rules" : false }, () => {
  assert.equal(write("HARNESS/Tiers.JSON"), "deny:PROTECTED_PATH");
  assert.equal(write("harness\\tiers.json."), "deny:PROTECTED_PATH");
  assert.equal(write("harness/tiers.json. . "), "deny:PROTECTED_PATH");
  assert.equal(write("harness/tiers.json:hidden"), "deny:ADS_PATH");
  assert.equal(write("harness/evals/a.txt:stream"), "deny:ADS_PATH");
  assert.equal(write("\\\\?\\C:\\x"), "deny:UNRESOLVED_PATH");
  assert.equal(write("C:relative.txt"), "deny:UNRESOLVED_PATH");
});

test("protected, generated, out-of-scope, rate-card and hard-linked writes are refused or escalated", () => {
  assert.equal(write("harness/tiers.json"), "deny:PROTECTED_PATH");
  assert.equal(write(".github/hooks/ccof-policy.json"), "deny:PROTECTED_PATH");
  assert.equal(write(".env.agent/task.json"), "deny:PROTECTED_PATH");
  assert.equal(write(".git/hooks/pre-commit"), "deny:PROTECTED_PATH");
  assert.equal(write("dist/index.js"), "deny:GENERATED_OUTPUT");
  assert.equal(write("tests/golden/policy.xml"), "deny:PROTECTED_PATH");
  assert.equal(write("src/resolver/decide.ts"), "deny:OUT_OF_SCOPE_WRITE");
  assert.equal(write("config/rate-card.json"), "ask:RATE_CARD");
  assert.equal(write("harness/evals/hard.txt"), "ask:HARDLINK");
  assert.equal(write("harness/hooks/policy.json", ctx({ task: { ...task, approvedProtectedPaths: ["harness/hooks/policy.json"], writePaths: ["harness/**"] } })), "allow:OK");
  // A3 moved harness/evals/** into the protected list, so the missing-task rule is checked on an ordinary path.
  assert.equal(write("docs/a.md", ctx({ task: null })), "deny:TASK_CONTEXT_MISSING");
  assert.equal(write("harness/evals/a.txt", ctx({ task: null })), "deny:PROTECTED_PATH");
});

test("credential locations and customer data are refused for reads and writes; Copilot's session folder is allowed", () => {
  assert.equal(read(path.join(home, ".azure", "msal_token_cache.json")), "deny:CREDENTIAL_PATH");
  assert.equal(read("~/.azure"), "deny:CREDENTIAL_PATH");
  assert.equal(write("$HOME/.ssh/authorized_keys"), "deny:CREDENTIAL_PATH");
  assert.equal(read("%LOCALAPPDATA%/ClaudeGateway/az/x"), "deny:CREDENTIAL_PATH");
  assert.equal(write("~/.copilot/settings.json"), "deny:CREDENTIAL_PATH");
  assert.equal(read(".env.live-customer/config.json"), "deny:CUSTOMER_DATA");
  assert.equal(read(".staged-state/state.json"), "deny:CUSTOMER_DATA");
  assert.equal(read("certs/x.pem"), "deny:CUSTOMER_DATA");
  assert.equal(read(".env.agent/trace/x.jsonl"), "allow:OK");
  assert.equal(write(path.join(home, ".copilot", "session-state", "s1", "plan.md")), "allow:COPILOT_SESSION_STATE");
  assert.equal(read("README.md"), "allow:OK");
  assert.equal(read("$UNKNOWN/x"), "ask:UNRESOLVED_PATH");
  assert.equal(write("$UNKNOWN/x"), "deny:UNRESOLVED_PATH");
  assert.equal(write("HKCU:\\Software\\x"), "deny:REGISTRY");
});

test("allowed tool calls: reads, searches, in-scope writes, offline checks and Copilot's own tools", () => {
  assert.equal(tool("view", { path: "README.md" }), "allow:OK");
  assert.equal(tool("grep", { pattern: "x", paths: ["harness", "docs"] }), "allow:OK");
  assert.equal(tool("glob", { pattern: "**/*.ts" }), "allow:OK");
  assert.equal(tool("create", { path: "harness/evals/new.mjs", file_text: "x" }), "allow:OK");
  assert.equal(tool("edit", JSON.stringify({ path: "harness/evals/a.txt", old_str: "a", new_str: "b" })), "allow:OK");
  assert.equal(tool("powershell", { command: "npm test", description: "x" }), "allow:OK_TEST");
  assert.equal(tool("bash", { command: "git status" }), "allow:OK");
  for (const name of ["sql", "ask_user", "task", "read_powershell", "stop_bash"]) assert.equal(tool(name, {}), "allow:OK", name);
  assert.equal(tool("web_fetch", { url: "https://docs.github.com/en/copilot" }, ctx({ task: { ...task, network: "docs" } })), "allow:OK");
});

test("denied tool calls: protected and out-of-scope writes, patches, shell, network and credentials", () => {
  assert.equal(tool("edit", { path: "harness/hooks/policy.json" }), "deny:PROTECTED_PATH");
  assert.equal(tool("create", { path: "src/x.ts" }), "deny:OUT_OF_SCOPE_WRITE");
  assert.equal(tool("apply_patch", { input: "*** Begin Patch\n*** Update File: harness/evals/a.txt\n*** Update File: .github/workflows/x.yml\n*** End Patch" }), "deny:PROTECTED_PATH");
  assert.equal(tool("powershell", { command: "git push" }), "deny:GIT_PUSH");
  assert.equal(tool("view", { path: "~/.azure/msal_token_cache.json" }), "deny:CREDENTIAL_PATH");
  assert.equal(tool("web_fetch", { url: "https://docs.github.com" }), "deny:NETWORK_DISABLED");
  assert.equal(tool("web_fetch", { url: "https://x.openai.azure.com/" }, ctx({ task: { ...task, network: "docs" } })), "deny:DENIED_HOST");
  assert.equal(tool("web_fetch", { url: "https://example.com/" }, ctx({ task: { ...task, network: "docs" } })), "ask:NETWORK");
  assert.equal(tool("powershell", { command: "npm test" }, ctx({ cwd: outside })), "deny:OUTSIDE_WORKSPACE");
  assert.deepEqual(patchPaths("*** Add File: a\n*** Delete File: b\n*** Move to: c"), ["a", "b", "c"]);
});

test("unknown tools are escalated; MCP tools and shell input are escalated", () => {
  assert.equal(tool("mystery_tool", {}), "ask:UNKNOWN_TOOL");
  assert.equal(toolCategory("github-mcp-server-get_file_contents"), "mcp");
  assert.equal(tool("github-mcp-server-get_file_contents", {}), "ask:MCP_TOOL");
  assert.equal(tool("write_powershell", { input: "y" }), "ask:SHELL_INPUT");
});

test("invalid JSON and malformed arguments are refused", () => {
  assert.equal(tool("edit", "{not json"), "deny:MALFORMED_ARGS");
  assert.equal(tool("edit", "[1,2]"), "deny:MALFORMED_ARGS");
  assert.equal(tool("edit", 42), "deny:MALFORMED_ARGS");
  assert.equal(tool("edit", {}), "deny:MALFORMED_ARGS");
  assert.equal(tool("view", { path: 7 }), "deny:MALFORMED_ARGS");
  assert.equal(tool("powershell", { command: "" }), "deny:MALFORMED_ARGS");
  assert.equal(tool("grep", { paths: [1] }), "deny:MALFORMED_ARGS");
  assert.equal(tool("web_fetch", { url: "not a url" }, ctx({ task: { ...task, network: "docs" } })), "deny:MALFORMED_ARGS");
  assert.equal(tool("", {}), "deny:MALFORMED_INPUT");
  assert.equal(tool(undefined, {}), "deny:MALFORMED_INPUT");
});

test("without a valid task context only reads are allowed; an unsafe environment blocks shell, writes and network", () => {
  const none = ctx({ task: null });
  assert.equal(tool("view", { path: "README.md" }, none), "allow:OK");
  assert.equal(tool("powershell", { command: "npm test" }, none), "deny:TASK_CONTEXT_MISSING");
  assert.equal(tool("create", { path: "harness/evals/x" }, none), "deny:TASK_CONTEXT_MISSING");
  assert.equal(tool("web_fetch", { url: "https://docs.github.com" }, none), "deny:TASK_CONTEXT_MISSING");
  const unsafe = ctx({ isolation: { ok: false, result: "unsafe" } });
  assert.equal(tool("powershell", { command: "npm test" }, unsafe), "deny:ISOLATION_UNSAFE");
  assert.equal(tool("view", { path: "README.md" }, unsafe), "allow:OK");
});

test("the task file is validated strictly; push, merge, remote and config can never be approved", () => {
  const good = { schemaVersion: 1, taskId: "a3-x", phase: "A3", baselineCommit: "b".repeat(40), approvedBy: "owner", approvedAt: "2026-12-05", writePaths: ["harness/evals/**"], approvedProtectedPaths: ["harness/evals/**"] };
  assert.equal(validateTask(good).ok, true);
  assert.deepEqual(validateTask(good).task!.git.includes("push"), false);
  for (const bad of [
    { ...good, schemaVersion: 2 }, { ...good, baselineCommit: "abc" }, { ...good, writePaths: [] }, { ...good, writePaths: ["../x"] },
    { ...good, writePaths: ["C:/x"] }, { ...good, git: ["push"] }, { ...good, git: ["merge"] }, { ...good, shell: "anything" },
    { ...good, network: "all" }, { ...good, isolationException: { approvedBy: "o" } }, { ...good, taskId: "Has Spaces" }, null, [],
  ]) assert.equal(validateTask(bad).ok, false, JSON.stringify(bad));
});
