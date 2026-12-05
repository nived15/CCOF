// The owner-approved task context for an agent session (agentic A2, ADR-0059). The owner writes
// .env.agent/task.json (gitignored; the hooks refuse agent writes to it). Without a valid one, the hooks allow only
// reads inside the workspace.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const TASK_FILE = ".env.agent/task.json";
export const DEFAULT_GIT = Object.freeze([
  "status", "diff", "log", "show", "add", "commit", "switch", "branch", "restore", "rev-parse", "ls-files",
  "merge-base", "grep", "blame", "cat-file", "describe", "shortlog", "check-ignore",
]);

const GIT_SUBCOMMAND = /^[a-z][a-z-]{1,30}$/;
const isGlob = (g) => typeof g === "string" && g.length > 0 && g.length < 200 && !g.includes("..") && !path.isAbsolute(g) && !/^[A-Za-z]:/.test(g) && !g.includes("\\");

// Problems with a task document; [] when valid. Returns the task with defaults filled in.
export function validateTask(task) {
  const p = [];
  const req = (cond, msg) => { if (!cond) p.push(msg); };
  if (!task || typeof task !== "object" || Array.isArray(task)) return { ok: false, problems: ["task: an object"], task: null };
  req(task.schemaVersion === 1, "schemaVersion: 1");
  req(typeof task.taskId === "string" && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(task.taskId) && task.taskId.length <= 64, "taskId: kebab-case, at most 64 characters");
  req(typeof task.phase === "string" && /^[A-Za-z0-9._-]{1,32}$/.test(task.phase), "phase: a short label such as A3");
  req(typeof task.baselineCommit === "string" && /^[0-9a-f]{40}$/.test(task.baselineCommit), "baselineCommit: a full commit SHA");
  req(typeof task.approvedBy === "string" && task.approvedBy.trim().length > 0 && task.approvedBy.length <= 100, "approvedBy: who approved the scope");
  req(typeof task.approvedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(task.approvedAt), "approvedAt: YYYY-MM-DD");
  req(Array.isArray(task.writePaths) && task.writePaths.length > 0 && task.writePaths.every(isGlob), "writePaths: repository-relative globs with / separators");
  req(task.approvedProtectedPaths === undefined || (Array.isArray(task.approvedProtectedPaths) && task.approvedProtectedPaths.every(isGlob)), "approvedProtectedPaths: repository-relative globs");
  req(task.shell === undefined || ["allowlist", "sandbox-attested"].includes(task.shell), "shell: allowlist | sandbox-attested");
  req(task.network === undefined || ["none", "docs"].includes(task.network), "network: none | docs");
  req(task.git === undefined || (Array.isArray(task.git) && task.git.every((g) => typeof g === "string" && GIT_SUBCOMMAND.test(g) && !["push", "merge", "remote", "config"].includes(g))), "git: subcommands; push, merge, remote and config are never approvable here");
  req(task.goldenUpdate === undefined || typeof task.goldenUpdate === "boolean", "goldenUpdate: true | false");
  const ex = task.isolationException;
  req(ex === undefined || (ex && typeof ex === "object" && typeof ex.approvedBy === "string" && ex.approvedBy.trim() && typeof ex.reason === "string" && ex.reason.trim() && typeof ex.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(ex.date)),
    "isolationException: { approvedBy, reason, date }");
  if (p.length) return { ok: false, problems: p, task: null };
  return {
    ok: true, problems: [],
    task: { ...task, approvedProtectedPaths: task.approvedProtectedPaths ?? [], shell: task.shell ?? "allowlist", network: task.network ?? "none", git: task.git ?? [...DEFAULT_GIT], goldenUpdate: task.goldenUpdate ?? false },
  };
}

export function loadTask(workspace, read = (f) => readFileSync(f, "utf8"), exists = existsSync) {
  const file = path.join(workspace, ...TASK_FILE.split("/"));
  if (!exists(file)) return { ok: false, state: "missing", problems: [`${TASK_FILE} not found`], task: null };
  let doc;
  try { doc = JSON.parse(read(file)); } catch { return { ok: false, state: "invalid", problems: [`${TASK_FILE} is not valid JSON`], task: null }; }
  const v = validateTask(doc);
  return { ...v, state: v.ok ? "valid" : "invalid" };
}
