// Safe session trace for agent hooks (agentic A2, ADR-0059). One JSON line per event in
// .env.agent/trace/<session key>.jsonl (gitignored). Only an allow-list of metadata fields with fixed shapes is kept:
// codes, IDs, counts, booleans and repository-relative paths. Prompts, commands, tool arguments, tool output, error
// messages and anything else are dropped before writing.
import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const TRACE_DIR = ".env.agent/trace";
const CODE = /^[A-Za-z0-9_.:-]{1,64}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX = /^[0-9a-f]{16,40}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const SAFE_PATH = /^(?!\.env)(?!.*\.\.)[A-Za-z0-9_.@+\-/]{1,200}$/;

const FIELDS = {
  v: "number", ts: "iso", sessionId: "uuid", eventId: "uuid", event: "code", runtime: "code", source: "code", reason: "code",
  toolCategory: "code", decision: "code", reasonCode: "code", enforcement: "code", resultCategory: "code", durationMs: "number",
  callKey: "hex", agentType: "code", agentKey: "hex", parentAgentKey: "hex", errorContext: "code", recoverable: "boolean",
  taskState: "code", taskId: "code", phase: "code", baselineCommit: "hex", baseline: "code", isolation: "code",
  isolationException: "boolean", phaseState: "code", deniedCount: "number", askedCount: "number", allowedCount: "number",
  changedFilesOmitted: "number", blockers: "codes", checks: "codes", changedFiles: "paths", checkResults: "results",
};

const valid = {
  number: (x) => typeof x === "number" && Number.isFinite(x) && x >= 0,
  boolean: (x) => typeof x === "boolean",
  code: (x) => typeof x === "string" && CODE.test(x),
  uuid: (x) => typeof x === "string" && UUID.test(x),
  hex: (x) => typeof x === "string" && HEX.test(x),
  iso: (x) => typeof x === "string" && ISO.test(x),
  codes: (x) => Array.isArray(x) && x.length <= 50 && x.every((c) => typeof c === "string" && CODE.test(c)),
  paths: (x) => Array.isArray(x) && x.length <= 200 && x.every((p) => typeof p === "string" && SAFE_PATH.test(p)),
  results: (x) => x && typeof x === "object" && !Array.isArray(x) && Object.entries(x).length <= 30 &&
    Object.entries(x).every(([k, v]) => CODE.test(k) && v && typeof v === "object" && Object.entries(v).every(([r, n]) => CODE.test(r) && valid.number(n))),
};

// The record as written: unknown fields and badly shaped values are dropped.
export function safeRecord(input) {
  const out = {};
  for (const [key, type] of Object.entries(FIELDS)) {
    if (input[key] !== undefined && valid[type](input[key])) out[key] = input[key];
  }
  return out;
}

export const hashKey = (...parts) => createHash("sha256").update(parts.map(String).join("\0")).digest("hex");
export const sessionKey = (runtimeSessionId) => hashKey("ccof-hooks-session", runtimeSessionId ?? "no-session").slice(0, 24);

export function traceFiles(workspace, key) {
  const dir = path.join(workspace, ...TRACE_DIR.split("/"));
  return { dir, log: path.join(dir, `${key}.jsonl`), id: path.join(dir, `${key}.id`) };
}

// The CCOF session ID for a runtime session: created once (exclusive create, so parallel hooks agree), then reused.
export function ccofSessionId(workspace, key, uuid = randomUUID) {
  const f = traceFiles(workspace, key);
  mkdirSync(f.dir, { recursive: true });
  try { writeFileSync(f.id, uuid(), { flag: "wx" }); } catch (e) { if (e?.code !== "EEXIST") throw e; }
  const id = readFileSync(f.id, "utf8").trim();
  return UUID.test(id) ? id : null;
}

export function appendTrace(workspace, key, record) {
  const f = traceFiles(workspace, key);
  mkdirSync(f.dir, { recursive: true });
  const line = JSON.stringify(safeRecord({ v: 1, ...record }));
  appendFileSync(f.log, `${line}\n`);
  return JSON.parse(line);
}

export function readTrace(workspace, key) {
  const f = traceFiles(workspace, key);
  if (!existsSync(f.log)) return [];
  return readFileSync(f.log, "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}
