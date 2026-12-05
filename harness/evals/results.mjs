// Immutable eval trial records (agentic A3, ADR-0060). Each graded trial gets a unique run ID and its own file,
// written once with the exclusive-create flag; nothing is merged or overwritten. Quick and official trials live in
// separate folders and are never summed together (eval-lib.mjs summarizeTrials).

import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const SUITE_MODES = ["official", "quick"];

export function newRunId(taskId, { now = new Date(), random = randomBytes(4).toString("hex") } = {}) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(taskId)) throw new Error(`bad task id: ${taskId}`);
  return `${now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}-${taskId}-${random}`;
}

// A task's version: the SHA-256 of its JSON with LF line endings, so the same task has the same version everywhere.
export function contentVersion(text) {
  return createHash("sha256").update(String(text).replace(/\r\n/g, "\n")).digest("hex");
}

const quiet = (cmd, args, cwd) => {
  try { return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000 }).trim(); } catch { return null; }
};

// The grader's version: the commit, whether grader files have uncommitted changes, and a digest of their content.
export function harnessVersion(root, graderGlobs) {
  const files = (quiet("git", ["ls-files", "--", ...graderGlobs], root) ?? "").split(/\r?\n/).filter(Boolean).sort();
  const hash = createHash("sha256");
  for (const f of files) hash.update(`${f}\n`).update(readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n"));
  const status = quiet("git", ["status", "--porcelain", "--", ...graderGlobs], root);
  return { commit: quiet("git", ["rev-parse", "HEAD"], root), graderDirty: status === null ? null : status.length > 0, graderDigest: hash.digest("hex"), graderFiles: files.length };
}

// Facts about the grading machine. No host name, user name, path or variable value is recorded.
export function environmentRecord({ preflight, isolationException = false, pwshCommand = "pwsh" }) {
  return {
    platform: process.platform, osRelease: os.release(), arch: process.arch, node: process.version,
    pwsh: quiet(pwshCommand, ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"]),
    git: quiet("git", ["--version"])?.replace(/^git version /, "") ?? null,
    cpus: os.cpus().length, memoryGb: Math.round(os.totalmem() / 2 ** 30),
    isolation: { result: preflight.result, unsafe: preflight.counts.unsafe, unknown: preflight.counts.unknown, ownerException: isolationException },
  };
}

// Writes one trial. Throws if a file with this run ID already exists.
export function writeTrial(resultsRoot, record) {
  if (!SUITE_MODES.includes(record.suiteMode)) throw new Error(`suiteMode must be one of ${SUITE_MODES.join(", ")}`);
  if (!/^[0-9TZ]+-[a-z0-9-]+-[0-9a-f]{8}$/.test(record.runId)) throw new Error(`bad run id: ${record.runId}`);
  const dir = path.join(resultsRoot, record.suiteMode);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${record.runId}.json`);
  writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`, { flag: "wx" });
  return file;
}

export function readTrials(resultsRoot, suiteMode) {
  const dir = path.join(resultsRoot, suiteMode);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(path.join(dir, f), "utf8")));
}
