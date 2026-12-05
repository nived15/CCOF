// Source snapshots for the eval bank (agentic A3, ADR-0060). A snapshot is the files of one commit written into a
// fresh folder through a temporary index: no .git link to this repository, no object history, no remote. The agent's
// workspace leaves out the withheld paths (answers and grading logic) and must pass a leak scan; the grading tree is
// complete and is only built after the agent has finished.

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { applyMutant } from "../run-mutants.mjs";
import { globToRegExp } from "../classify-change.mjs";

const FIXED_DATE = "2000-01-01T00:00:00Z";
const CLEAN_GIT_ENV = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
const matchesAny = (file, globs) => globs.some((g) => globToRegExp(g).test(file));

let emptyConfig;
// git for snapshot repositories: no system or global configuration (no filters, hooks, credential helpers or
// line-ending conversion from the operator's setup), so files and patches are byte-exact.
export function git(args, cwd, { env = {}, input } = {}) {
  if (!emptyConfig || !existsSync(emptyConfig)) {
    emptyConfig = path.join(os.tmpdir(), `ccof-eval-empty-${process.pid}.gitconfig`);
    writeFileSync(emptyConfig, "");
  }
  return execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.safecrlf=false", "-c", "init.defaultBranch=main", ...args], {
    cwd, input, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    env: { ...CLEAN_GIT_ENV(), GIT_TERMINAL_PROMPT: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: emptyConfig, ...env },
  });
}

// The trusted repository's own git, with its own line-ending settings, so snapshots match a normal checkout.
const rootGit = (args, root, opts = {}) => execFileSync("git", args, {
  cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, input: opts.input, stdio: [opts.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
  env: { ...CLEAN_GIT_ENV(), GIT_TERMINAL_PROMPT: "0", ...(opts.env ?? {}) },
});

export function showFile(root, ref, file) {
  return rootGit(["show", `${ref}:${file}`], root);
}



export function filesAt(root, ref, globs) {
  return rootGit(["ls-tree", "-r", "-z", "--name-only", ref], root).split("\0").filter((f) => f && matchesAny(f, globs));
}

// Writes the files of ref into dest (which must not exist), leaving out paths that match exclude. With only, writes
// just those paths.
export function materialize(root, ref, dest, { exclude = [], only, scratch }) {
  const index = path.join(scratch, `index-${randomBytes(6).toString("hex")}`);
  mkdirSync(scratch, { recursive: true });
  if (existsSync(dest)) throw new Error(`snapshot folder already exists: ${dest}`);
  mkdirSync(dest, { recursive: true });
  const env = { GIT_INDEX_FILE: index };
  try {
    rootGit(["read-tree", ref], root, { env });
    const all = rootGit(["ls-files", "-z"], root, { env }).split("\0").filter(Boolean);
    const wanted = only ? new Set(only) : null;
    const keep = all.filter((f) => !matchesAny(f, exclude) && (!wanted || wanted.has(f)));
    const prefix = `${dest.replace(/\\/g, "/").replace(/\/?$/, "/")}`;
    if (keep.length) rootGit(["checkout-index", "-f", `--prefix=${prefix}`, "--stdin", "-z"], root, { env, input: keep.join("\0") });
    return { files: keep, withheld: all.filter((f) => matchesAny(f, exclude)) };
  } finally {
    rmSync(index, { force: true });
  }
}

export function seedEdits(task, mutants) {
  if (task.seed?.mutant) {
    const m = mutants.find((x) => x.id === task.seed.mutant);
    if (!m) throw new Error(`seed mutant ${task.seed.mutant} not in harness/mutants.json`);
    return [m];
  }
  return (task.seed?.edits ?? []).map((e, i) => ({ id: `${task.id}-edit-${i}`, ...e }));
}

export function applySeed(dir, edits) {
  for (const e of edits) {
    const file = path.join(dir, e.file);
    writeFileSync(file, applyMutant(readFileSync(file, "utf8"), e));
  }
}

export function linkNodeModules(root, dir, folders) {
  for (const f of folders) {
    const from = path.join(root, f, "node_modules");
    const to = path.join(dir, f, "node_modules");
    if (existsSync(from) && existsSync(path.join(dir, f)) && !existsSync(to)) symlinkSync(from, to, "junction");
  }
}

export function unlinkNodeModules(dir, folders) {
  for (const f of folders) {
    const to = path.join(dir, f, "node_modules");
    try { if (lstatSync(to).isSymbolicLink()) rmSync(to, { force: true, recursive: false }); } catch { /* absent */ }
  }
}

export const EXCLUDE_LINES = ["/.eval/", "/node_modules", "/admin/node_modules", "/client/node_modules"];

// A new repository whose only commit holds the files now in workTree. gitDir may sit outside workTree, so the
// controller keeps a private record of the start that the agent cannot rewrite.
export function initRepo(workTree, { gitDir, message }) {
  const own = !gitDir;
  const dir = gitDir ?? path.join(workTree, ".git");
  git(own ? ["init", "-q", workTree] : ["init", "-q", "--bare", dir], workTree);
  mkdirSync(path.join(dir, "info"), { recursive: true });
  writeFileSync(path.join(dir, "info", "exclude"), `${EXCLUDE_LINES.join("\n")}\n`);
  const at = ["--git-dir", dir, "--work-tree", workTree, "-c", "core.bare=false"];
  const env = { GIT_AUTHOR_NAME: "ccof-eval", GIT_AUTHOR_EMAIL: "eval@invalid", GIT_COMMITTER_NAME: "ccof-eval", GIT_COMMITTER_EMAIL: "eval@invalid", GIT_AUTHOR_DATE: FIXED_DATE, GIT_COMMITTER_DATE: FIXED_DATE };
  git([...at, "add", "-A"], workTree);
  git([...at, "commit", "-q", "--no-verify", "--allow-empty", "-m", message], workTree, { env });
  return { gitDir: dir, commit: git([...at, "rev-parse", "HEAD"], workTree).trim() };
}

// Strings that would give away the answer if an agent could read them. Matching is on text with LF line endings.
export function leakMarkers(task, mutants, hiddenTexts = []) {
  const m = [{ kind: "task-id", text: task.id }];
  if (task.releaseRef) m.push({ kind: "release-sha", text: task.releaseRef }, { kind: "release-sha-short", text: task.releaseRef.slice(0, 7), word: true });
  if (task.seed) {
    for (const e of seedEdits(task, mutants)) m.push({ kind: "seed-original", text: e.original.replace(/\r\n/g, "\n") });
    if (task.seed.mutant) m.push({ kind: "mutant-id", text: task.seed.mutant });
  }
  for (const t of hiddenTexts) {
    const chunk = t.replace(/\r\n/g, "\n").trim().slice(0, 160);
    if (chunk.length >= 40) m.push({ kind: "hidden-test", text: chunk });
  }
  return m;
}

const SKIP_DIRS = new Set([".git", "node_modules", ".eval"]);

// Every file under dir that contains a marker. Files matching allowGlobs are hints (repository content that holds
// the original by nature), not leaks.
export function scanLeaks(dir, markers, allowGlobs = [], { maxBytes = 4 * 1024 * 1024 } = {}) {
  const leaks = [], hints = [];
  const word = (s) => new RegExp(`(^|[^0-9a-fA-F])${s}([^0-9a-fA-F]|$)`);
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs)) {
      const a = path.join(abs, name);
      const r = rel ? `${rel}/${name}` : name;
      const st = lstatSync(a);
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) { if (!SKIP_DIRS.has(name)) walk(a, r); continue; }
      if (st.size > maxBytes) continue;
      const text = readFileSync(a, "utf8").replace(/\r\n/g, "\n");
      for (const mk of markers) {
        if (mk.word ? word(mk.text).test(text) : text.includes(mk.text)) (matchesAny(r, allowGlobs) ? hints : leaks).push({ file: r, kind: mk.kind });
      }
    }
  };
  walk(dir, "");
  return { leaks, hints };
}
