// Canonical path checks for agent tool calls (agentic A2, ADR-0059). A path is resolved against the call's working
// folder, links and junctions are followed (realpath of the path, or of its nearest existing parent), and the result is
// compared with the real workspace folder. Windows paths are compared without regard to case.
import { lstatSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { globToRegExp } from "../../classify-change.mjs";
import { allow, ask, deny } from "./decision.mjs";

const ABSENT = new Set(["ENOENT", "ENOTDIR"]);
export const defaultPathFs = { lstat: lstatSync, stat: statSync, realpath: (p) => realpathSync.native(p) };

const lower = (s, win) => (win ? s.toLowerCase() : s);
const toSlash = (s) => s.split(path.sep).join("/");

export function matchesGlob(rel, globs, win) {
  return globs.some((g) => globToRegExp(lower(g, win)).test(lower(rel, win)));
}

// Replaces the home and app-data prefixes a command may use. Anything else that looks like a variable is unresolved.
function expand(raw, ctx) {
  let p = raw;
  const homes = ctx.homes ?? [];
  const vars = [
    [/^~(?=$|[\\/])/, homes[0]], [/^\$HOME(?=$|[\\/])/i, homes[0]], [/^\$\{HOME\}(?=$|[\\/])/i, homes[0]],
    [/^\$env:(USERPROFILE|HOME)(?=$|[\\/])/i, homes[0]], [/^%(USERPROFILE|HOME)%(?=$|[\\/])/i, homes[0]],
    [/^\$env:APPDATA(?=$|[\\/])/i, ctx.env?.APPDATA], [/^%APPDATA%(?=$|[\\/])/i, ctx.env?.APPDATA],
    [/^\$env:LOCALAPPDATA(?=$|[\\/])/i, ctx.env?.LOCALAPPDATA], [/^%LOCALAPPDATA%(?=$|[\\/])/i, ctx.env?.LOCALAPPDATA],
  ];
  for (const [re, value] of vars) {
    if (re.test(p)) {
      if (!value) return { unresolved: true };
      p = p.replace(re, () => value);
      break;
    }
  }
  p = p.replace(/^(Microsoft\.PowerShell\.Core\\)?FileSystem::/i, "");
  if (/^(env|variable|function|alias):/i.test(p)) return { provider: p.slice(0, p.indexOf(":")).toLowerCase(), name: p.slice(p.indexOf(":") + 1) };
  if (/^(HK[A-Z]{1,3}|Registry|Cert|WSMan):/i.test(p)) return { provider: "registry" };
  if (/[$%`]/.test(p) || p.includes("\u2026")) return { unresolved: true };
  return { path: p };
}

// realpath of the path, or of its nearest existing parent with the rest appended.
function realNearest(abs, fs) {
  const tail = [];
  let cur = abs;
  for (;;) {
    try {
      const real = fs.realpath(cur);
      return { real: tail.length ? path.join(real, ...tail.reverse()) : real };
    } catch (e) {
      if (!ABSENT.has(e?.code)) return { error: e?.code ?? "ERROR" };
      const parent = path.dirname(cur);
      if (parent === cur) return { real: abs };
      tail.push(path.basename(cur));
      cur = parent;
    }
  }
}

export function resolvePath(raw, ctx) {
  const win = ctx.platform === "win32";
  const fs = ctx.fs ?? defaultPathFs;
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 4096 || raw.includes("\0")) return { unresolved: true };
  const e = expand(raw.trim(), ctx);
  if (!e.path) return e;
  let p = e.path;
  if (!path.isAbsolute(p) && String(ctx.cwd).includes("\u2026")) return { unresolved: true };
  if (win && /^(\\\\[?.]\\|\/\/[?.]\/)/.test(p)) return { unresolved: true, device: true };
  let ads = false;
  if (win) {
    const drive = /^[A-Za-z]:/.exec(p)?.[0] ?? "";
    const rest = p.slice(drive.length).split(/[\\/]/).map((seg) => {
      let s = seg;
      if (s.includes(":")) { ads = true; s = s.slice(0, s.indexOf(":")); }
      return s === "." || s === ".." ? s : s.replace(/[. ]+$/, "");
    });
    if (drive && !/^[\\/]/.test(p.slice(2))) return { unresolved: true };
    p = drive + rest.join("\\");
  }
  const abs = path.resolve(ctx.cwd, p);
  const r = realNearest(abs, fs);
  if (r.error) return { unknown: r.error };
  let link = false;
  let hardlink = false;
  try { link = fs.lstat(abs).isSymbolicLink(); } catch { /* absent */ }
  try { const s = fs.stat(abs); hardlink = s.isFile() && s.nlink > 1; } catch { /* absent */ }
  const ws = ctx.workspace;
  const inside = lower(r.real, win) === lower(ws, win) || lower(r.real, win).startsWith(lower(ws + path.sep, win));
  return { abs, real: r.real, inside, rel: inside ? toSlash(path.relative(ws, r.real)) : null, ads, link, hardlink };
}

// Is the resolved path inside a credential or sign-in location? Checked against every home and app-data folder.
function credentialHit(real, ctx, policy, win) {
  const roots = [];
  for (const home of ctx.homes ?? []) for (const rel of policy.credentialHomePaths) roots.push(path.join(home, ...rel.split("/")));
  for (const [variable, rels] of Object.entries(policy.credentialAppDataPaths)) {
    const base = ctx.env?.[variable];
    if (base) for (const rel of rels) roots.push(path.join(base, ...rel.split("/")));
  }
  const r = lower(real, win);
  return roots.some((root) => r === lower(root, win) || r.startsWith(lower(root + path.sep, win)));
}

function copilotState(real, ctx, policy, win) {
  const home = ctx.copilotHome;
  if (!home) return false;
  const r = lower(real, win);
  return policy.copilotWritablePaths.some((rel) => r.startsWith(lower(path.join(home, rel) + path.sep, win)));
}

// A write to a folder (delete, move, replace) affects everything under it, so it is protected when anything under it is.
function holdsProtected(rel, globs, win) {
  const r = lower(rel, win);
  return globs.some((g) => {
    const literal = lower(g.split(/[*?[]/)[0], win);
    return r === "" || literal.startsWith(`${r}/`) || (g.endsWith("/**") && lower(g.slice(0, -3), win) === r);
  });
}

// Names a wildcard could reach that hold customer data or keys (policy customerDataPaths).
const SENSITIVE_NAMES = [".env", ".env.live-customer", ".staged-state", "x.pem", "x.pfx"];

// A shell pattern segment as a regular expression: * ? [..] and bash {a,b} / {1..9} expansions.
function segmentRegex(seg) {
  let re = "";
  for (let i = 0; i < seg.length; i++) {
    const c = seg[i];
    if (c === "{") {
      const end = seg.indexOf("}", i);
      if (end > i) {
        const inner = seg.slice(i + 1, end);
        re += inner.includes("..") ? ".*" : `(${inner.split(",").map((a) => a.replace(/[.+^$()|\\*?[\]]/g, "\\$&")).join("|")})`;
        i = end;
        continue;
      }
    }
    re += c === "*" ? ".*" : c === "?" ? "." : c === "[" || c === "]" ? c : c.replace(/[.+^${}()|\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`, "i");
}

// A pattern path (wildcards, or bash brace expansion) is expanded by the shell or cmdlet, so the literal text proves
// nothing. Writes are refused. Reads are refused when a segment starting with "." could match a customer-data name,
// and escalated when a leading wildcard could (PowerShell's * matches dot-files) or a brace group spans folders.
function wildcardDecision(raw, mode) {
  const brace = /\{[^{}]*(,|\.\.)[^{}]*\}/.test(raw);
  if (!/[*?[]/.test(raw) && !brace) return null;
  if (mode === "write") return deny("UNRESOLVED_PATH");
  if (/\{[^{}]*[\\/][^{}]*\}/.test(raw)) return ask("UNRESOLVED_PATH");
  for (const seg of raw.split(/[\\/]/).filter((s) => /[*?[{]/.test(s))) {
    if (SENSITIVE_NAMES.some((n) => segmentRegex(seg).test(n))) return seg.startsWith(".") ? deny("CUSTOMER_DATA") : ask("UNRESOLVED_PATH");
  }
  return null;
}

// The decision for reading or writing one path. task is the validated task (or null for reads only).
export function classifyPath(raw, mode, ctx, policy, task) {
  const win = ctx.platform === "win32";
  const wild = typeof raw === "string" ? wildcardDecision(raw, mode) : null;
  if (wild) return wild;
  const r = resolvePath(raw, ctx);
  if (r.provider === "registry") return deny("REGISTRY");
  if (r.provider) return mode === "write" ? ask("UNRESOLVED_PATH") : allow();
  if (r.unknown) return mode === "write" ? deny("UNRESOLVED_PATH") : ask("UNRESOLVED_PATH");
  if (r.unresolved) return mode === "write" ? deny("UNRESOLVED_PATH") : ask("UNRESOLVED_PATH");
  if (credentialHit(r.real, ctx, policy, win) || credentialHit(r.abs, ctx, policy, win)) return deny("CREDENTIAL_PATH");
  if (!r.inside) {
    if (copilotState(r.real, ctx, policy, win)) return allow("COPILOT_SESSION_STATE");
    return mode === "write" ? deny("OUTSIDE_WORKSPACE") : ask("OUTSIDE_WORKSPACE");
  }
  const rel = r.rel;
  const readable = matchesGlob(rel, policy.agentReadablePaths, win);
  if (!readable && matchesGlob(rel, policy.customerDataPaths, win)) return deny("CUSTOMER_DATA");
  if (mode === "read") return allow();
  if (r.ads) return deny("ADS_PATH");
  const approved = task ? matchesGlob(rel, task.approvedProtectedPaths, win) : false;
  if ((matchesGlob(rel, policy.protectedPaths, win) || holdsProtected(rel, policy.protectedPaths, win)) && !approved) return deny("PROTECTED_PATH");
  if (matchesGlob(rel, policy.generatedPaths, win)) return deny("GENERATED_OUTPUT");
  if (!task) return deny("TASK_CONTEXT_MISSING");
  if (!matchesGlob(rel, task.writePaths, win)) return deny("OUT_OF_SCOPE_WRITE");
  if (r.hardlink) return ask("HARDLINK");
  if (matchesGlob(rel, policy.escalatePaths, win)) return ask("RATE_CARD");
  return allow();
}

// Repository-relative form of a path, for script classification; null when outside or unresolved.
export function workspaceRel(raw, ctx) {
  const r = resolvePath(raw, ctx);
  return r.inside ? r.rel : null;
}
