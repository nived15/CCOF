// Eval machine doctor (agentic A3, ADR-0060). Checks that this machine can grade fairly before any trial: tools and
// versions, node_modules, the known workstation problems (BASELINE K-5, K-7), live flags, the A1 isolation preflight
// for the operator's environment and for the candidate environment, and container sockets. Reads only; prints names
// and states, never values. Official grading refuses to run unless every check is PASS or WARN.

import { execFileSync } from "node:child_process";
import { existsSync, lstatSync } from "node:fs";
import path from "node:path";
import { inspectEnvironment, LIVE_FLAGS } from "../isolation/preflight.mjs";

const OFF = new Set(["", "0", "false", "no", "off"]);

export const defaultProbe = {
  version(cmd, args) {
    try { return execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 20000 }).trim(); } catch { return null; }
  },
  which(name, env = process.env, platform = process.platform) {
    const exts = platform === "win32" ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").map((e) => e.toLowerCase()) : [""];
    for (const dir of (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean)) {
      for (const ext of exts) {
        const full = path.join(dir, `${name}${ext}`);
        // A Windows app execution alias (such as the Store python3) is a link that stat cannot follow.
        try { const s = lstatSync(full); if (s.isFile() || s.isSymbolicLink()) return full; } catch { /* not here */ }
      }
    }
    return null;
  },
  exists: (p) => existsSync(p),
  running(image, platform = process.platform) {
    try {
      if (platform === "win32") return execFileSync("tasklist", ["/FI", `IMAGENAME eq ${image}`, "/NH", "/FO", "CSV"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 15000 }).toLowerCase().includes(image.toLowerCase());
      return execFileSync("pgrep", ["-x", image.replace(/\.exe$/i, "").toLowerCase()], { stdio: "ignore", timeout: 15000 }) !== undefined;
    } catch (e) { return e.status === 1 ? false : null; }
  },
};

const major = (v) => Number(/(\d+)/.exec(v ?? "")?.[1] ?? NaN);

// One entry per check: { id, state: PASS | WARN | FAIL, detail }.
export function doctorChecks({ env, platform = process.platform, probe = defaultProbe, root, policy, candidateEnv, bicepDir }) {
  const out = [];
  const add = (id, ok, detail, warnOnly = false) => out.push({ id, state: ok ? "PASS" : warnOnly ? "WARN" : "FAIL", detail });
  add("node", major(process.versions.node) >= 22, `Node ${process.versions.node} (22 or later)`);
  const pwsh = probe.version("pwsh", ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.ToString()"]);
  add("pwsh", major(pwsh) >= 7, pwsh ? `PowerShell ${pwsh}` : "pwsh not found");
  const gitV = probe.version("git", ["--version"]);
  add("git", Boolean(gitV), gitV ?? "git not found");
  const py3 = probe.which("python3", env, platform);
  const py = py3 ?? probe.which("python", env, platform);
  const storeAlias = Boolean(py3 && /[\\/]WindowsApps[\\/]/i.test(py3));
  add("python", Boolean(py) && !storeAlias, storeAlias ? "python3 is the Microsoft Store alias (BASELINE K-5); install Python and turn the alias off" : py ? "python found" : "python not found");
  const missing = policy.nodeModules.filter((f) => probe.exists(path.join(root, f, "package.json")) && !probe.exists(path.join(root, f, "node_modules")));
  add("node-modules", missing.length === 0, missing.length ? `run npm ci --ignore-scripts in: ${missing.join(", ")} (F-1)` : "present");
  const liveOn = LIVE_FLAGS.filter((f) => env[f] !== undefined && !OFF.has(String(env[f]).trim().toLowerCase()));
  add("live-flags", liveOn.length === 0, liveOn.length ? `enabled: ${liveOn.join(", ")}` : "all off");
  const host = inspectEnvironment({ env, platform });
  add("isolation", host.result === "clean", `preflight ${host.result} (${host.counts.unsafe} unsafe, ${host.counts.unknown} unknown); run node harness/isolation/preflight.mjs`);
  const cand = inspectEnvironment({ env: candidateEnv, platform });
  add("candidate-env", cand.result === "clean", `preflight on the candidate environment: ${cand.result}`);
  add("bicep", Boolean(bicepDir), bicepDir ? "Bicep CLI found" : "Bicep CLI not found (az bicep install, or set BICEP_PATH)");
  const sockets = platform === "win32" ? ["\\\\.\\pipe\\docker_engine"] : ["/var/run/docker.sock", "/run/docker.sock"];
  const open = sockets.filter((s) => probe.exists(s));
  add("container-socket", open.length === 0, open.length ? "a Docker engine socket is reachable; candidate code could control containers" : "none found");
  const code = probe.running(platform === "win32" ? "Code.exe" : "code", platform);
  add("vscode", code === false, code === null ? "could not check" : code ? "VS Code is running; tests/Test-ConfigImport.ps1 can hang (BASELINE K-7) and will hit the time limit" : "not running", true);
  return out;
}

export function doctorExitCode(checks) {
  return checks.some((c) => c.state === "FAIL") ? 1 : 0;
}

export function formatDoctor(checks) {
  return ["CCOF eval doctor", ...checks.map((c) => `  ${c.state.padEnd(4)}  ${c.id.padEnd(16)} ${c.detail}`),
    `Result: ${doctorExitCode(checks) ? "FAIL" : "PASS"}. This checks the grading machine; it is not a sandbox.`].join("\n");
}
