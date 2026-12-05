// Shell command rules (agentic A2, ADR-0059). Each simple command from shell-parse.mjs is judged by its parsed words;
// nested shells (-c, -Command, cmd /c, Invoke-Expression, eval, substitutions) are parsed and judged too. This is a
// guard rail, not isolation: a shell can always do things a rule list does not foresee, so unknown commands are
// escalated unless the owner attested that the OS sandbox is on (docs/harness/ISOLATION.md).
import path from "node:path";
import { allow, ask, combine, deny } from "./decision.mjs";
import { classifyPath, matchesGlob, resolvePath, workspaceRel } from "./path-policy.mjs";
import { parseShell, PLACEHOLDER } from "./shell-parse.mjs";
import { commandRules, flagAssignment } from "./command-table.mjs";

const MAX_DEPTH = 4;
const NULL_TARGETS = new Set(["/dev/null", "$null", "nul", "null"]);
const isUrl = (s) => /^[a-z][a-z0-9+.-]*:\/\//i.test(s);
export const pathLike = (s) => !isUrl(s) && !s.startsWith("-") && (/[\\/]/.test(s) || /^~/.test(s) || /^\.{1,2}$/.test(s) || /^[A-Za-z]:/.test(s) || /^(\$env:|%)\w+/i.test(s) || /^\.(env|staged-state)/i.test(s));

export function hostMatches(host, patterns) {
  const h = host.toLowerCase().replace(/\.$/, "");
  return patterns.some((p) => (p.startsWith("*.") ? h.endsWith(p.slice(1)) || h === p.slice(2) : h === p));
}

// Hosts named in any URL inside the text, including URLs embedded in quoted code.
export function urlHosts(text) {
  return [...String(text).matchAll(/[a-z][a-z0-9+.-]*:\/\/(?:[^@\s'"/]*@)?(\[[^\]]+\]|[^\s'"/:?#]+)/gi)].map((m) => m[1].replace(/^\[|\]$/g, ""));
}

// -Apply, -MakeCurrent and their PowerShell abbreviations, with or without a :value.
export function isApplyFlag(word) {
  if (!/^-[A-Za-z]/.test(word)) return false;
  const name = word.slice(1).split(":")[0].toLowerCase();
  return (name.length >= 3 && "apply".startsWith(name)) || (name.length >= 5 && "makecurrent".startsWith(name));
}

// Checks every word of a command for things that are refused whatever the command is. Any word that names a live-test
// flag is refused unless it is an explicit "off" assignment: printf -v, read, export without a value, ${X:=1} and
// provider paths can all set it.
function backstops(words, ctx) {
  const out = [];
  for (const w of words) {
    if (isApplyFlag(w.text)) out.push(deny("APPLY_FLAG"));
    const m = /^(?:\$env:)?(CCOF_LIVE_TESTS|CCOF_LIVE_SMOKE|CCOF_UPDATE_GOLDEN)=(.*)$/is.exec(w.text);
    if (m) out.push(flagAssignment(m[1], m[2], ctx));
    else if (/CCOF_LIVE_/i.test(w.text)) out.push(deny("LIVE_TEST_ACTIVATION"));
    else if (/CCOF_UPDATE_GOLDEN/i.test(w.text)) out.push(ctx.task?.goldenUpdate ? allow() : ask("GOLDEN_UPDATE"));
    for (const host of urlHosts(w.text)) if (hostMatches(host, ctx.policy.deniedHosts)) out.push(deny("DENIED_HOST"));
    if (pathLike(w.text) && !w.text.includes(PLACEHOLDER)) {
      const d = classifyPath(w.text, "read", ctx, ctx.policy, ctx.task);
      if (d.decision === "deny") out.push(d);
    }
  }
  return out;
}

export function evaluateShell(text, dialect, ctx, depth = 0) {
  if (depth > MAX_DEPTH) return deny("NESTING_TOO_DEEP");
  const parsed = parseShell(text, dialect);
  if (!parsed.ok) return deny("SHELL_MALFORMED");
  const out = [];
  if (/SetEnvironmentVariable\s*\(\s*['"]?CCOF_LIVE_(TESTS|SMOKE)/i.test(text)) out.push(deny("LIVE_TEST_ACTIVATION"));
  if (/SetEnvironmentVariable\s*\(\s*['"]?CCOF_UPDATE_GOLDEN/i.test(text)) out.push(ctx.task?.goldenUpdate ? allow() : ask("GOLDEN_UPDATE"));
  if (parsed.heredoc) out.push(ask("HEREDOC"));
  for (const inner of parsed.nested) out.push(evaluateShell(inner, dialect, ctx, depth + 1));
  let local = { ...ctx };
  for (const cmd of parsed.commands) {
    out.push(...cmd.assignments.map((a) => flagAssignment(a.name, a.value, local)));
    out.push(...backstops(cmd.words, local));
    for (const r of cmd.redirects) {
      if (!r.target || NULL_TARGETS.has(r.target.text.toLowerCase())) continue;
      out.push(classifyPath(r.target.text, r.op.includes(">") ? "write" : "read", local, local.policy, local.task));
    }
    if (cmd.words.length) out.push(evaluateCommand(cmd, dialect, local, depth));
    local = afterDirectoryChange(cmd, local);
  }
  return combine(out);
}

// cd, Set-Location and pushd change where later relative paths point. cd -, popd, Pop-Location, a bare cd and an
// unknown target make later relative paths unresolved.
function afterDirectoryChange(cmd, ctx) {
  const name = (cmd.words[0]?.text ?? "").toLowerCase();
  const unknown = { ...ctx, cwd: path.join(ctx.workspace, PLACEHOLDER) };
  if (["popd", "pop-location"].includes(name)) return unknown;
  if (!["cd", "chdir", "set-location", "sl", "pushd", "push-location"].includes(name)) return ctx;
  const args = cmd.words.slice(1).map((w) => w.text);
  if (args.includes("-") || args.includes("+")) return unknown;
  const target = args.find((t) => !t.startsWith("-"));
  if (!target) return unknown;
  const r = resolvePath(target, ctx);
  return r.real ? { ...ctx, cwd: r.real } : unknown;
}

// A script the command runs: tests are allowed, operator scripts refused, anything else depends on the shell mode.
export function scriptDecision(raw, ctx) {
  const r = resolvePath(raw, ctx);
  if (r.unresolved || r.unknown) return deny("INDIRECT_UNINSPECTABLE");
  if (!r.inside) return ask("OUTSIDE_WORKSPACE");
  const win = ctx.platform === "win32";
  if (matchesGlob(r.rel, ctx.policy.testScriptGlobs, win)) return allow("OK_TEST", { checks: [/^tests\/[^/]+\.ps1$/i.test(r.rel) ? "pwsh-test" : "script-test"] });
  if (matchesGlob(r.rel, ctx.policy.operatorScriptGlobs, win)) return deny("OPERATOR_SCRIPT");
  return unlisted(ctx);
}

export const unlisted = (ctx) => (ctx.task?.shell === "sandbox-attested" ? allow("SANDBOX_ATTESTED") : ask("SHELL_UNLISTED"));

function evaluateCommand(cmd, dialect, ctx, depth) {
  const first = cmd.words[0];
  if (first.dynamic) {
    // A PowerShell variable or property on its own is output, not a call; anything else built at run time is refused.
    if (dialect === "powershell" && !cmd.call && /^\$[\w:]+(\.[\w]+)*$/.test(first.text) && cmd.words.length === 1) return allow();
    return deny("INDIRECT_UNINSPECTABLE");
  }
  if (dialect === "powershell" && first.text.startsWith("[")) return ask("INDIRECT_EXECUTION");
  // In PowerShell a quoted string on its own is output, not a command.
  if (dialect === "powershell" && first.quoted && !cmd.call && cmd.words.length === 1) return allow();
  const helpers = { evaluateShell: (t, d) => evaluateShell(t, d, ctx, depth + 1), scriptDecision: (p) => scriptDecision(p, ctx), unlisted: () => unlisted(ctx), workspaceRel: (p) => workspaceRel(p, ctx) };
  return commandRules(cmd, dialect, ctx, helpers);
}
