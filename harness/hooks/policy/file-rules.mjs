// File-level helpers for the shell policy (agentic A2, ADR-0059): path arguments, PowerShell's pipeline-bound
// paths, and commands whose options write files or run code (sed, sort, uniq, tree, find).
import { ask, combine } from "./decision.mjs";
import { classifyPath } from "./path-policy.mjs";

export const optionName = (w) => w.slice(1).split(/[:=]/)[0].toLowerCase();
export const PATH_PARAMS = new Set(["path", "literalpath", "pspath", "filepath", "destination", "target", "outfile", "infile"]);
export const VALUE_PARAMS = new Set([...PATH_PARAMS, "pattern", "value", "encoding", "filter", "include", "exclude", "itemtype", "type", "name", "tail", "totalcount", "head", "first", "last", "skip", "depth", "delimiter"]);

// Path arguments: values of path parameters plus positional words (skipping the first, for pattern commands).
export function pathArgs(args, { skipFirst = false } = {}) {
  const out = [];
  let sawPattern = false;
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (/^-{1,2}[A-Za-z]/.test(t)) {
      const name = optionName(t.replace(/^-+/, "-"));
      if (name === "pattern") sawPattern = true;
      if (VALUE_PARAMS.has(name) && !/[:=]/.test(t)) { if (PATH_PARAMS.has(name) && args[i + 1]) out.push(args[i + 1].text); i++; }
      else if (PATH_PARAMS.has(name) && /[:=]/.test(t)) out.push(t.slice(t.search(/[:=]/) + 1));
      continue;
    }
    positional.push(t);
  }
  return [...out, ...(skipFirst && !sawPattern ? positional.slice(1) : positional)];
}

// sed: only plain s/// scripts without the e (execute) or w (write) flags are known; a script file, or any other
// command (e, w, r, ...), is escalated. With -i the files are written, otherwise read.
export const PLAIN_SUB = /^s(.)(?:\\.|(?!\1).)*\1(?:\\.|(?!\1).)*\1[gIip0-9]*$/;
export function sedRule(args, ctx) {
  const scripts = [];
  const files = [];
  let inPlace = false;
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (t === "-f" || t.startsWith("--file")) return ask("INDIRECT_EXECUTION");
    if (t === "-e" || t === "--expression") { scripts.push(args[++i]?.text ?? ""); continue; }
    if (t.startsWith("--expression=")) { scripts.push(t.slice(13)); continue; }
    if (/^(-i|--in-place)/.test(t)) { inPlace = true; continue; }
    if (t.startsWith("-")) continue;
    if (!scripts.length && !files.length && !args.slice(0, i).some((w) => w.text === "-e" || w.text.startsWith("--expression"))) scripts.push(t);
    else files.push(t);
  }
  if (!scripts.length || scripts.some((s) => !PLAIN_SUB.test(s))) return ask("INDIRECT_EXECUTION");
  return combine(files.map((p) => classifyPath(p, inPlace ? "write" : "read", ctx, ctx.policy, ctx.task)));
}

// sort -o FILE, uniq INPUT OUTPUT and tree -o FILE write their output to a file.
export function outputFileRule(n, args, ctx) {
  const check = (p, mode) => classifyPath(p, mode, ctx, ctx.policy, ctx.task);
  const out = [];
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (n !== "uniq" && (t === "-o" || t === "--output")) { out.push(check(args[++i]?.text ?? "", "write")); continue; }
    if (n === "sort" && /^-o./.test(t)) { out.push(check(t.slice(2), "write")); continue; }
    if (n === "sort" && t.startsWith("--output=")) { out.push(check(t.slice(9), "write")); continue; }
    if (t.startsWith("-")) continue;
    pos.push(t);
  }
  pos.forEach((p, k) => out.push(check(p, n === "uniq" && k === 1 ? "write" : "read")));
  return combine(out);
}

// find: -exec and similar run commands, -delete removes files, -fprint/-fprint0/-fprintf/-fls write to a file.
export function findRule(args, paths, ctx) {
  if (args.some((w) => ["-exec", "-execdir", "-ok", "-okdir", "-delete"].includes(w.text))) return ask("INDIRECT_EXECUTION");
  const out = [];
  args.forEach((w, k) => { if (["-fprint", "-fprint0", "-fprintf", "-fls"].includes(w.text)) out.push(classifyPath(args[k + 1]?.text ?? "", "write", ctx, ctx.policy, ctx.task)); });
  return combine([...out, ...paths("read")]);
}

// Does a PowerShell write cmdlet name its own source (a positional path or -Path/-LiteralPath/-PSPath), rather than
// taking it from the pipeline? PowerShell accepts unique prefixes (-Val for -Value), so any option that is not a known
// switch is taken to consume the next word as its value; only explicit full path parameter names count.
const SWITCHES = ["force", "recurse", "passthru", "whatif", "confirm", "append", "nonewline", "noclobber", "verbose", "debug", "asbytestream", "container"];
export function hasSourcePath(args) {
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (/^-[A-Za-z]/.test(t)) {
      const name = optionName(t);
      if (["path", "literalpath", "pspath", "lp"].includes(name)) return true;
      const isSwitch = SWITCHES.some((s) => s.startsWith(name)) && ![...VALUE_PARAMS, "newname", "stream"].some((v) => v.startsWith(name));
      if (!isSwitch && !/[:=]/.test(t)) i++;
      continue;
    }
    return true;
  }
  return false;
}
