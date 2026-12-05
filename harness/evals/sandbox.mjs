// Candidate execution helpers (agentic A3, ADR-0060). Builds the allow-listed environment for every command that runs
// candidate code, runs a command with a time limit that kills the whole process tree, fingerprints shared folders so a
// change made by candidate code is detected, and finds the offline tools the suites need.
//
// This is not a sandbox. Candidate code still runs as the operator's user and can read any file that user can read
// (the OS reports the real profile folder whatever HOME says). Filesystem, network and memory limits come from the
// outer environment (ADR-0058: a clean VM or container). These helpers only make sure nothing secret is handed over.

import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// The environment for candidate commands: only allow-listed parent variables, everything else set here. HOME and the
// profile folders point at an empty folder inside the run, so tools find no sign-in; live flags are 0; HTTP goes to a
// closed local port (a deterrent, not a firewall).
export function candidateEnv(policy, parentEnv, { home, tmp, toolDirs = [], platform = process.platform }) {
  const env = {};
  const pass = new Set(policy.environment.passThrough.map((k) => k.toUpperCase()));
  for (const [k, v] of Object.entries(parentEnv)) if (pass.has(k.toUpperCase()) && typeof v === "string") env[k] = v;
  const pathKey = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
  const denied = policy.environment.pathEntriesDenied.map((d) => d.toLowerCase().replace(/\\/g, "/"));
  const entries = (env[pathKey] ?? "").split(path.delimiter).filter((e) => e && !denied.some((d) => e.toLowerCase().replace(/\\/g, "/").includes(`/${d}`)));
  env[pathKey] = [...toolDirs, ...entries].join(path.delimiter);
  const appData = path.join(home, "AppData", "Roaming");
  const localAppData = path.join(home, "AppData", "Local");
  Object.assign(env, policy.environment.set, {
    HOME: home, USERPROFILE: home, APPDATA: appData, LOCALAPPDATA: localAppData,
    XDG_CONFIG_HOME: path.join(home, ".config"), XDG_CACHE_HOME: path.join(home, ".cache"), XDG_DATA_HOME: path.join(home, ".local", "share"),
    AZURE_CONFIG_DIR: path.join(home, ".azure-empty"), DOTNET_CLI_HOME: home, npm_config_cache: path.join(home, ".npm"),
    TEMP: tmp, TMP: tmp, TMPDIR: tmp,
    NODE_OPTIONS: `--max-old-space-size=${policy.limits.maxOldSpaceMb}`,
  });
  if (platform === "win32") env.HOMEDRIVE = path.parse(home).root.replace(/[\\/]$/, "");
  for (const d of [home, tmp, appData, localAppData, env.AZURE_CONFIG_DIR]) mkdirSync(d, { recursive: true });
  return env;
}

function killTree(child) {
  if (!child.pid) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", timeout: 15000 });
    else process.kill(-child.pid, "SIGKILL");
  } catch { /* already gone */ }
}

// Runs one command. state: PASS (exit 0), FAIL (other exit), TIMEOUT (killed at the limit), INFRA_ERROR (could not
// start). Output is kept up to maxBytes; the tail is for humans, the full text for TAP parsing.
export function runCommand(cmd, args, { cwd, env, timeoutMs, maxBytes = 32 * 1024 * 1024 }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let out = "", size = 0, truncated = false, timedOut = false, settled = false;
    let child;
    const finish = (state, code, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ state, code, error, timedOut, truncated, ms: Date.now() - started, output: out, tail: out.split(/\r?\n/).filter(Boolean).slice(-8) });
    };
    try {
      child = spawn(cmd, args, { cwd, env, shell: process.platform === "win32" && cmd === "npm", detached: process.platform !== "win32", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      return resolve({ state: "INFRA_ERROR", code: null, error: e.code ?? "SPAWN", timedOut: false, truncated: false, ms: 0, output: "", tail: [] });
    }
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    const take = (chunk) => {
      if (size >= maxBytes) { truncated = true; return; }
      const s = chunk.toString("utf8");
      out += s;
      size += chunk.length;
    };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    child.on("error", (e) => finish("INFRA_ERROR", null, e.code ?? "SPAWN"));
    child.on("close", (code) => finish(timedOut ? "TIMEOUT" : code === 0 ? "PASS" : "FAIL", code, null));
  });
}

// A fingerprint of a folder tree: relative path, size, modified, change and creation time, and file ID of every
// file, hashed. Links are recorded, not followed. Hashing contents (230 MB) took about 50 s here, so metadata is used:
// putting the modified time back does not put the change time back. Cheap enough for node_modules (about 30,000
// files) before and after each candidate step. With content, file bytes are hashed instead of times: used for the
// grader's own files (few and small), where a sync tool that touches times must not count as a change.
export function fingerprint(dirs, { content = false } = {}) {
  const hash = createHash("sha256");
  let files = 0;
  const walk = (abs, rel) => {
    let st;
    try { st = lstatSync(abs); } catch (e) { hash.update(`${rel}|missing:${e.code}\n`); return; }
    if (st.isSymbolicLink()) { hash.update(`${rel}|link\n`); return; }
    if (st.isDirectory()) {
      for (const name of readdirSync(abs).sort()) walk(path.join(abs, name), `${rel}/${name}`);
      return;
    }
    files += 1;
    hash.update(content ? `${rel}|${createHash("sha256").update(readFileSync(abs)).digest("hex")}\n` : `${rel}|${st.size}|${Math.round(st.mtimeMs)}|${st.ctimeMs}|${st.birthtimeMs}|${st.ino}\n`);
  };
  for (const d of dirs) walk(d, path.basename(d));
  return { digest: hash.digest("hex"), files };
}

// The offline Bicep CLI the suites need. When it lives in a credential folder (~/.azure/bin), it is copied into the
// run's tools folder, so that folder never goes on the candidate's PATH.
export function bicepToolDir(parentEnv, toolsDir, { platform = process.platform, homedir } = {}) {
  const exe = platform === "win32" ? "bicep.exe" : "bicep";
  const home = homedir ?? parentEnv.USERPROFILE ?? parentEnv.HOME ?? "";
  const fromPath = (parentEnv.PATH ?? parentEnv.Path ?? "").split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe));
  const found = [parentEnv.BICEP_PATH, ...fromPath, home && path.join(home, ".azure", "bin", exe)].filter(Boolean).find((c) => existsSync(c) && statSync(c).isFile());
  if (!found) return null;
  const rel = path.relative(home, found).replace(/\\/g, "/");
  if (!home || rel.startsWith("..") || path.isAbsolute(rel) || !rel.startsWith(".")) return path.dirname(found);
  mkdirSync(toolsDir, { recursive: true });
  const copy = path.join(toolsDir, exe);
  const src = statSync(found);
  if (!existsSync(copy) || statSync(copy).size !== src.size) copyFileSync(found, copy);
  return toolsDir;
}
