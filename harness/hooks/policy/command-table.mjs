// Per-command rules for the shell policy (agentic A2, ADR-0059). Each rule reads parsed words, never the raw text.
import path from "node:path";
import { allow, ask, combine, deny } from "./decision.mjs";
import { classifyPath } from "./path-policy.mjs";
import { PLACEHOLDER } from "./shell-parse.mjs";
import { findRule, hasSourcePath, optionName, outputFileRule, pathArgs, sedRule } from "./file-rules.mjs";

const OFF = new Set(["", "0", "false", "no", "off"]);
// Variables that change how git, Node.js, npm, Python or the shell behave, or where commands are found.
const ENV_OVERRIDE = /^(GIT_\w+|NODE_OPTIONS|NODE_PATH|NODE_EXTRA_CA_CERTS|LD_PRELOAD|LD_LIBRARY_PATH|DYLD_\w+|BASH_ENV|ENV|PROMPT_COMMAND|PS4|PSMODULEPATH|NPM_CONFIG_\w+|PYTHONSTARTUP|PYTHONPATH|PERL5OPT|RUBYOPT|COMSPEC|PATHEXT|PATH)$/i;
export function flagAssignment(name, value, ctx) {
  const n = String(name).replace(/^\$?(env:[\\/]?)?/i, "").toUpperCase();
  const off = OFF.has(String(value).trim().toLowerCase());
  if (n === "CCOF_LIVE_TESTS" || n === "CCOF_LIVE_SMOKE") return off ? allow() : deny("LIVE_TEST_ACTIVATION");
  if (n === "CCOF_UPDATE_GOLDEN") return off || ctx.task?.goldenUpdate ? allow() : ask("GOLDEN_UPDATE");
  if (ENV_OVERRIDE.test(n)) return deny("ENV_OVERRIDE");
  return allow();
}

const lc = (s) => s.toLowerCase();
const baseName = (s) => lc(path.basename(s.replace(/\\/g, "/"))).replace(/\.(exe|cmd|bat|com)$/, "");
const OUTPUT = new Set(["echo", "write-output", "write-host", "printf", "pwd", "get-location", "gl", "whoami", "hostname", "date", "get-date", "get-command", "gcm", "which", "where", "select-object", "select", "where-object", "?", "foreach-object", "%", "sort-object", "measure-object", "measure", "group-object", "format-table", "ft", "format-list", "fl", "format-wide", "out-string", "out-null", "out-host", "convertto-json", "convertfrom-json", "convertto-csv", "convertfrom-csv", "get-member", "gm", "join-path", "split-path", "start-sleep", "sleep", "true", "false", ":", "exit", "clear", "cls", "write-error", "write-warning", "write-verbose", "get-random", "new-guid", "seq", "test", "[", "[[", "tr"]);
const FILE_READ = new Set(["resolve-path", "rvpa", "test-path", "get-item", "gi", "get-childitem", "gci", "ls", "dir", "get-content", "gc", "cat", "type", "head", "tail", "less", "more", "wc", "sort", "uniq", "cut", "diff", "cmp", "fc", "compare-object", "get-filehash", "tree", "stat", "file", "du", "df", "basename", "dirname", "realpath", "readlink"]);
const PATTERN_FIRST = new Set(["select-string", "sls", "rg", "grep", "findstr", "egrep", "fgrep"]);
const KEYWORDS = new Set(["if", "elseif", "else", "for", "foreach", "while", "do", "switch", "try", "catch", "finally", "trap", "function", "filter", "param", "begin", "process", "end", "return", "break", "continue", "throw", "until", "fi", "done", "esac", "case", "in", "local", "declare", "readonly", "shift", "set", "unset", "{", "}"]);
const BASH_PREFIX = new Set(["then", "do", "else", "elif", "if", "while", "until", "!", "time", "exec", "command", "builtin", "nohup", "nice"]);
const CD = new Set(["cd", "chdir", "set-location", "sl", "pushd", "push-location", "popd", "pop-location"]);
const WRITE_ALL = new Set(["mv", "move", "move-item", "mi", "ren", "rename", "rename-item", "rni", "rm", "del", "erase", "rd", "rmdir", "remove-item", "ri", "unlink", "shred", "mkdir", "md", "touch", "tee", "tee-object", "truncate", "attrib", "icacls", "takeown", "set-acl", "clear-content", "clc", "set-itemproperty", "sp"]);
const WRITE_FIRST = new Set(["new-item", "ni", "out-file", "set-content", "sc", "add-content", "ac"]);
const COPY = new Set(["cp", "copy", "copy-item", "cpi", "xcopy", "robocopy"]);
const NETWORK = new Set(["curl", "wget", "invoke-webrequest", "iwr", "invoke-restmethod", "irm", "ssh", "scp", "sftp", "ftp", "nc", "ncat", "telnet", "rsync", "start-bitstransfer"]);
const INTERPRETERS = { python: ["-c", "-m"], python3: ["-c", "-m"], py: ["-c", "-m"], perl: ["-e", "-E"], ruby: ["-e"], php: ["-r"], deno: ["eval"], bun: ["-e", "x"] };
const ALWAYS_ASK = new Set(["start-process", "saps", "start", "invoke-command", "icm", "invoke-item", "ii", "xargs", "parallel", "wsl", "sudo", "su", "runas", "doas", "docker", "podman", "nerdctl", "dd", "awk", "set-alias", "sal", "new-alias", "nal", "add-type", "import-module", "ipmo", "install-module", "install-package", "winget", "choco", "apt", "apt-get", "brew", "pip", "pip3"]);
const PAID = new Set(["claude", "ccof-token"]);
const DEPLOY = { terraform: ["apply", "destroy", "import", "state"], azd: ["up", "deploy", "provision", "down"], func: ["azure"], kubectl: ["apply", "delete", "create", "patch", "replace", "edit", "scale", "rollout", "exec", "cp", "label", "annotate", "set"], helm: ["install", "upgrade", "uninstall", "rollback"], pulumi: ["up", "destroy", "refresh", "import"] };
const AZ_WRITE = new Set(["create", "update", "delete", "set", "add", "remove", "assign", "import", "start", "stop", "restart", "deploy", "apply", "purge", "regenerate", "reset", "upload", "invoke", "run-command", "swap", "scale", "move", "rotate", "grant", "revoke", "renew", "recover", "restore", "sync", "publish", "enable", "disable", "approve", "reject", "attach", "detach", "register", "unregister"]);
const AZ_CMDLET = /^(?<verb>[a-z]+)-(?<noun>azuread|aad|entra|mg|az)[a-z]/i;
const GIT_SAFE_CONFIG = /^(color\.[\w.-]+|core\.(quotepath|autocrlf|safecrlf|longpaths)|user\.(name|email)|advice\.\w+|i18n\.[\w.]+|log\.(date|decorate|showsignature)|init\.defaultbranch|safe\.directory|diff\.(noprefix|renames|algorithm|colormoved)|merge\.conflictstyle|status\.\w+|column\.ui|grep\.\w+|format\.pretty)=/i;
const GH_DENY_GROUPS = new Set(["secret", "variable", "codespace", "ssh-key", "gpg-key", "extension", "ruleset"]);
const GH_WRITE_VERBS = new Set(["create", "delete", "edit", "merge", "close", "reopen", "comment", "review", "ready", "rename", "archive", "unarchive", "fork", "sync", "upload", "transfer", "lock", "unlock", "run", "rerun", "cancel", "enable", "disable", "set", "import", "clone", "develop", "pin", "unpin", "item-add", "item-edit", "item-delete", "set-default", "add", "remove", "delete-asset"]);
const KNOWN_NODE = { "harness/classify-change.mjs": "classify", "harness/run-checks.mjs": "run-checks", "harness/isolation/preflight.mjs": "preflight", ".ironclad/gate.mjs": "gate", "harness/hooks/copilot-hook.mjs": "hook-check" };

function gitRule(args, ctx) {
  const out = [];
  const check = (p, mode) => classifyPath(p, mode, ctx, ctx.policy, ctx.task);
  let i = 0;
  while (i < args.length && args[i].text.startsWith("-")) {
    const a = args[i].text;
    if (a === "-C") { out.push(check(args[i + 1]?.text ?? "", "read")); i += 2; continue; }
    // Only a short list of display and identity settings may be set with -c; anything else can run commands.
    if (a === "-c") { if (!GIT_SAFE_CONFIG.test(args[i + 1]?.text ?? "")) out.push(deny("GIT_CONFIG_OVERRIDE")); i += 2; continue; }
    if (/^--(exec-path|config-env|git-dir|work-tree|namespace)/.test(a)) out.push(deny("GIT_CONFIG_OVERRIDE"));
    i++;
  }
  const sub = lc(args[i]?.text ?? "");
  const restWords = args.slice(i + 1);
  const rest = restWords.map((w) => w.text);
  const pos = rest.filter((t) => !t.startsWith("-"));
  const has = (...flags) => rest.some((t) => flags.includes(t));
  if (!sub) return combine(out);
  // Output files (--output, format-patch -o) are writes; restore and checkout -- paths are writes; every other
  // positional is read-checked, so `git diff --no-index .env x` cannot print customer data.
  for (let k = 0; k < rest.length; k++) {
    const t = rest[k];
    // Options that run a command: grep -O / --open-files-in-pager, --upload-pack, --receive-pack, --exec.
    if ((sub === "grep" && /^(-O|--open-files-in-pager)/.test(t)) || /^--(upload-pack|receive-pack|exec)(=|$)/.test(t)) out.push(deny("GIT_CONFIG_OVERRIDE"));
    if (/^--output=/.test(t)) out.push(check(t.slice(9), "write"));
    else if (t === "--output" || (sub === "format-patch" && t === "-o")) { out.push(check(rest[k + 1] ?? "", "write")); k++; }
  }
  const dashDash = rest.indexOf("--");
  const writeTargets = sub === "restore" ? restWords.filter((w, k) => !w.text.startsWith("-") && !/^(-s|--source)$/.test(restWords[k - 1]?.text ?? "")).map((w) => w.text)
    : sub === "checkout" && dashDash >= 0 ? rest.slice(dashDash + 1) : [];
  out.push(...writeTargets.map((p) => check(p, "write")));
  out.push(...pos.filter((p) => !writeTargets.includes(p)).map((p) => check(p, "read")).filter((d) => d.decision === "deny"));
  if (["push", "send-email"].includes(sub)) out.push(deny("GIT_PUSH"));
  else if (sub === "merge") out.push(deny("GIT_MERGE"));
  else if (sub === "credential") out.push(deny("CREDENTIAL_SIGNIN"));
  else if (sub === "remote") out.push(["add", "set-url", "rm", "remove", "rename", "set-head", "prune", "set-branches"].includes(pos[0]) ? deny("GIT_CONFIG_WRITE") : allow());
  else if (sub === "config") {
    const read = has("--get", "--get-all", "--get-regexp", "--list", "-l", "--show-origin", "--show-scope", "--name-only") || (pos.length <= 1 && !has("--unset", "--unset-all", "--add", "--replace-all", "-e", "--edit", "--remove-section", "--rename-section"));
    out.push(read ? allow() : deny("GIT_CONFIG_WRITE"));
  } else if (["pull", "fetch", "clone", "ls-remote", "submodule"].includes(sub)) out.push(ask("NETWORK"));
  else if (["rebase", "clean", "stash", "worktree", "cherry-pick", "revert", "am", "apply", "gc", "prune", "filter-branch", "filter-repo", "update-ref", "replace", "hook", "bisect"].includes(sub)) out.push(ask("GIT_RISKY"));
  else if (sub === "reset" && has("--hard", "--merge", "--keep")) out.push(ask("GIT_RISKY"));
  else if (sub === "branch" && has("-D", "-d", "--delete", "-f", "--force", "-m", "-M", "-c", "-C")) out.push(ask("GIT_RISKY"));
  else if (sub === "tag" && has("-d", "--delete", "-f", "--force")) out.push(ask("GIT_RISKY"));
  else if (sub === "checkout" && has("-f", "--force", "--", ".")) out.push(ask("GIT_RISKY"));
  else if (sub === "commit" && has("--no-verify", "-n", "--amend")) out.push(ask("GIT_RISKY"));
  else if ((ctx.task?.git ?? []).includes(sub)) out.push(allow());
  else out.push(ask("GIT_NOT_APPROVED"));
  return combine(out);
}

function ghRule(pos, args) {
  const [group, verb] = pos.map(lc);
  if (group === "auth") return deny("CREDENTIAL_SIGNIN");
  if (GH_DENY_GROUPS.has(group)) return deny("GITHUB_WRITE");
  if (group === "api") {
    const t = args.map((w) => w.text);
    const mi = t.findIndex((x) => x === "-X" || x === "--method");
    const method = mi >= 0 ? lc(t[mi + 1] ?? "") : (t.find((x) => /^(-X|--method=)/.test(x)) ?? "").replace(/^(-X|--method=)/, "").toLowerCase();
    if ((method && method !== "get") || t.some((x) => /^(-f|-F|--field|--raw-field|--input)(=|$)/.test(x))) return deny("GITHUB_WRITE");
    return ask("GITHUB_READ");
  }
  if (GH_WRITE_VERBS.has(verb)) return deny("GITHUB_WRITE");
  return ask("GITHUB_READ");
}

function azRule(pos, args) {
  const words = args.map((w) => lc(w.text));
  if (!pos.length || pos[0] === "version" || words.includes("--version")) return allow();
  if (pos[0] === "bicep") return ["build", "format", "lint", "decompile", "version", "generate-params", "build-params"].includes(pos[1]) ? allow("OK", { checks: ["bicep"] }) : ask("NETWORK");
  if (pos[0] === "login") return deny("CREDENTIAL_SIGNIN");
  if (pos[0] === "rest") {
    const mi = words.findIndex((w) => w === "--method" || w === "-m");
    const method = mi >= 0 ? words[mi + 1] : "get";
    return ["get", "head"].includes(method) ? deny("AZURE_OPERATOR_ONLY") : deny("AZURE_WRITE");
  }
  if (pos.some((p) => AZ_WRITE.has(p))) return deny(["ad", "role"].includes(pos[0]) ? "ENTRA_WRITE" : "AZURE_WRITE");
  return deny("AZURE_OPERATOR_ONLY");
}

function npmRule(args, h) {
  let prefix = null;
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (t === "--prefix" || t === "-C") { prefix = args[++i]?.text ?? ""; continue; }
    if (t.startsWith("--prefix=")) { prefix = t.slice(9); continue; }
    if (t.startsWith("-")) continue;
    pos.push(lc(t));
  }
  // --prefix runs another folder's package.json scripts, so it must point inside the workspace.
  if (prefix !== null && h.workspaceRel(prefix) === null) return ask("OUTSIDE_WORKSPACE");
  const kind = prefix ? `${path.basename(prefix)}-test` : "npm-test";
  const [sub, script] = pos;
  if (["test", "t", "tst"].includes(sub) || (["run", "run-script"].includes(sub) && script === "test")) return allow("OK_TEST", { checks: [kind] });
  if (["run", "run-script"].includes(sub) && ["build", "typecheck"].includes(script)) return allow("OK_TEST", { checks: [script] });
  if (["ci", "install", "i", "add", "update", "up", "uninstall", "remove", "rm", "un", "dedupe", "prune", "link", "audit", "rebuild", "version", "pkg"].includes(sub)) return ask("DEPENDENCY_CHANGE");
  if (["publish", "unpublish", "deprecate", "owner", "access", "team", "token", "login", "adduser", "logout"].includes(sub)) return deny("PRODUCTION_DEPLOY");
  if (["exec", "x", "init", "create"].includes(sub)) return ask("INDIRECT_EXECUTION");
  if (sub === undefined || ["ls", "list", "help"].includes(sub)) return allow();
  return h.unlisted();
}

function nodeRule(args, ctx, h) {
  const VALUE_OPTS = new Set(["--test-name-pattern", "--test-concurrency", "--input-type", "--conditions", "-C", "--stack-size", "--test-timeout"]);
  const BUILTIN_REPORTERS = new Set(["spec", "tap", "dot", "junit", "lcov"]);
  let test = false;
  const pos = [];
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (["-e", "--eval", "-p", "--print", "-r", "--require", "--import", "--loader", "--experimental-loader", "--env-file", "-"].includes(t) || /^--(eval|print|require|import|loader|experimental-loader|env-file)=/.test(t)) return ask("INDIRECT_EXECUTION");
    if (t === "--version" || t === "-v") return allow();
    if (t === "--test") { test = true; continue; }
    const [opt, inline] = t.startsWith("--") && t.includes("=") ? [t.slice(0, t.indexOf("=")), t.slice(t.indexOf("=") + 1)] : [t, undefined];
    if (opt === "--test-reporter-destination") {
      const dest = inline ?? args[++i]?.text ?? "";
      if (!["stdout", "stderr"].includes(dest)) out.push(classifyPath(dest, "write", ctx, ctx.policy, ctx.task));
      continue;
    }
    if (opt === "--test-reporter") {
      const rep = inline ?? args[++i]?.text ?? "";
      if (!BUILTIN_REPORTERS.has(rep)) out.push(h.scriptDecision(rep));
      continue;
    }
    if (VALUE_OPTS.has(opt) && inline === undefined) { i++; continue; }
    if (t.startsWith("-")) continue;
    pos.push(t);
    if (!test) break;
  }
  if (test) {
    out.push(...pos.map((p) => (h.workspaceRel(p) === null ? ask("OUTSIDE_WORKSPACE") : allow())));
    return combine([allow("OK_TEST", { checks: ["node-test"] }), ...out]);
  }
  if (!pos.length) return combine([h.unlisted(), ...out]);
  const rel = h.workspaceRel(pos[0]);
  const script = rel === "client/src/cli.mjs" ? deny("PAID_INFERENCE")
    : rel && KNOWN_NODE[rel] ? allow("OK_TEST", { checks: [KNOWN_NODE[rel]] })
    : rel === "harness/evals/run-eval.mjs" && args.some((w) => w.text === "list") ? allow()
    : h.scriptDecision(pos[0]);
  return combine([script, ...out]);
}

function pwshRule(args, h) {
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (!t.startsWith("-")) return /\.ps1$/i.test(t) ? h.scriptDecision(t) : h.evaluateShell(args.slice(i).map((w) => w.text).join(" "), "powershell");
    const name = optionName(t);
    if (name === "e" || name === "ec" || (name.length >= 2 && "encodedcommand".startsWith(name))) return deny("ENCODED_COMMAND");
    if (name === "c" || (name.length >= 2 && "command".startsWith(name)) || name === "commandwithargs" || name === "cwa") {
      const rest = args.slice(i + 1);
      if (!rest.length || rest[0].text === "-") return ask("INDIRECT_EXECUTION");
      return h.evaluateShell(rest.map((w) => w.text).join(" "), "powershell");
    }
    if (name === "f" || (name.length >= 2 && "file".startsWith(name))) return args[i + 1] ? h.scriptDecision(args[i + 1].text) : deny("SHELL_MALFORMED");
    if (["executionpolicy", "ep", "ex", "workingdirectory", "wd", "inputformat", "if", "outputformat", "of", "windowstyle", "w", "configurationname", "settingsfile"].includes(name)) i++;
  }
  return ask("SHELL_UNLISTED");
}

function bashRule(args, h) {
  for (let i = 0; i < args.length; i++) {
    const t = args[i].text;
    if (/^-[a-z]*c[a-z]*$/.test(t)) return args[i + 1] ? h.evaluateShell(args[i + 1].text, "bash") : deny("SHELL_MALFORMED");
    if (!t.startsWith("-")) return h.scriptDecision(t);
  }
  return ask("SHELL_UNLISTED");
}

function networkRule(args, ctx) {
  const hosts = args.flatMap((w) => [...(w.text.match(/@([A-Za-z0-9.-]+)/) ? [w.text.match(/@([A-Za-z0-9.-]+)/)[1]] : [])]);
  for (const w of args) for (const m of w.text.matchAll(/[a-z][a-z0-9+.-]*:\/\/(?:[^@\s/]*@)?([^\s/:?#]+)/gi)) hosts.push(m[1]);
  const denied = hosts.some((host) => ctx.policy.deniedHosts.some((p) => (p.startsWith("*.") ? lc(host).endsWith(p.slice(1)) : lc(host) === p)));
  if (denied) return deny("DENIED_HOST");
  return ctx.task?.network === "docs" ? ask("NETWORK") : deny("NETWORK_DISABLED");
}

// The decision for one simple command (after assignments and redirections were checked by the caller).
export function commandRules(cmd, dialect, ctx, h) {
  const out = [];
  let words = cmd.words.slice();
  while (words.length && dialect === "bash") {
    const n = baseName(words[0].text);
    if (BASH_PREFIX.has(n)) { words.shift(); continue; }
    if (n === "env") {
      words.shift();
      while (words.length && (/^[A-Za-z_]\w*=/.test(words[0].text) || words[0].text.startsWith("-"))) {
        const w = words.shift().text;
        if (!w.startsWith("-")) out.push(flagAssignment(w.slice(0, w.indexOf("=")), w.slice(w.indexOf("=") + 1), ctx));
      }
      continue;
    }
    break;
  }
  if (!words.length) return combine(out);
  const name = words[0].text;
  const n = baseName(name);
  const args = words.slice(1);
  const pos = args.filter((w) => !w.text.startsWith("-")).map((w) => w.text);
  // A whole word built by a substitution (a script block or sub-expression) is checked as nested code; as a path it is
  // unknown: skipped for reads, refused for writes. A partly built path is escalated or refused.
  const paths = (mode, opts) => pathArgs(args, opts).flatMap((p) => {
    if (p === PLACEHOLDER) return mode === "write" ? [deny("UNRESOLVED_PATH")] : [];
    if (p.includes(PLACEHOLDER)) return [mode === "write" ? deny("UNRESOLVED_PATH") : ask("UNRESOLVED_PATH")];
    return [classifyPath(p, mode, ctx, ctx.policy, ctx.task)];
  });
  if (/\.(ps1|psm1|sh|bash)$/i.test(name) || (dialect !== "cmd" && (n === "." || n === "source"))) out.push(h.scriptDecision(n === "." || n === "source" ? (pos[0] ?? "") : name));
  // return, throw and exit run the pipeline that follows them when it starts with a command name.
  else if (["return", "throw", "exit"].includes(n)) out.push(args[0] && !args[0].quoted && !args[0].dynamic && !/^-?\d+(\.\d+)?$/.test(args[0].text) ? commandRules({ ...cmd, words: args, call: false }, dialect, ctx, h) : allow());
  else if (n === "trap" && dialect === "bash") out.push(args[0] ? h.evaluateShell(args[0].text, "bash") : allow());
  // ForEach-Object with a member name calls that method on each input (for example Delete); only script blocks are read.
  else if (["foreach-object", "%", "foreach"].includes(n)) out.push(args.some((w) => w.text !== PLACEHOLDER && !/^-(begin|process|end|parallel)$/i.test(w.text)) ? ask("INDIRECT_EXECUTION") : allow());
  else if (KEYWORDS.has(n) && !(dialect === "cmd" && n === "set")) out.push(allow());
  else if (n === "set" && dialect === "cmd") { const t = args.map((w) => w.text).join(" "); out.push(t.includes("=") ? flagAssignment(t.slice(0, t.indexOf("=")).replace(/^\/a\s+/i, "").replace(/^"/, ""), t.slice(t.indexOf("=") + 1).replace(/"$/, ""), ctx) : allow()); }
  else if (n === "export" || (dialect === "bash" && ["declare", "typeset", "readonly", "read"].includes(n))) out.push(...args.filter((w) => !w.text.startsWith("-")).map((w) => {
    const name = w.text.includes("=") ? w.text.slice(0, w.text.indexOf("=")) : w.text;
    if (name.includes("$") || name.includes(PLACEHOLDER)) return deny("ENV_OVERRIDE");
    return flagAssignment(name, w.text.includes("=") ? w.text.slice(w.text.indexOf("=") + 1) : "set", ctx);
  }));
  else if (n === "printf" && dialect === "bash" && args.some((w) => w.text === "-v")) { const v = args[args.findIndex((w) => w.text === "-v") + 1]?.text ?? ""; out.push(v.includes("$") || v.includes(PLACEHOLDER) ? deny("ENV_OVERRIDE") : flagAssignment(v, "set", ctx)); }
  else if (n === "setx") out.push(flagAssignment(pos[0] ?? "", pos[1] ?? "", ctx));
  else if (["set-item", "si", "new-item", "ni"].includes(n) && pos.some((p) => /^env:/i.test(p))) {
    const i = pos.findIndex((p) => /^env:/i.test(p));
    // A variable name built at run time could be any variable, including the live-test flags.
    out.push(args.some((w) => w.dynamic) ? deny("ENV_OVERRIDE") : flagAssignment(pos[i], pos[i + 1] ?? args.find((w, k) => lc(args[k - 1]?.text ?? "") === "-value")?.text ?? "1", ctx));
  }
  else if (["new-item", "ni"].includes(n) && args.some((w, k) => /^-(itemtype|type)$/i.test(args[k - 1]?.text ?? "") && /symbolic|junction|hard/i.test(w.text))) out.push(deny("LINK_CREATE"));
  else if (["ln", "mklink", "link"].includes(n)) out.push(deny("LINK_CREATE"));
  else if (n === "git") out.push(gitRule(args, ctx));
  else if (n === "gh") out.push(ghRule(pos, args));
  else if (n === "az") out.push(azRule(pos.map(lc), args));
  else if (n === "npm") out.push(npmRule(args, h));
  else if (n === "npx") { const first = pos.find((p) => !["--no-install", "-y", "--yes"].includes(p)); out.push(first === "tsc" ? allow("OK_TEST", { checks: ["typecheck"] }) : ask("INDIRECT_EXECUTION")); }
  else if (n === "node") out.push(nodeRule(args, ctx, h));
  else if (["pwsh", "powershell"].includes(n)) out.push(pwshRule(args, h));
  else if (["bash", "sh", "zsh", "dash", "ksh"].includes(n)) out.push(bashRule(args, h));
  else if (n === "cmd") { const i = args.findIndex((w) => /^\/[ck]$/i.test(w.text)); out.push(i >= 0 ? h.evaluateShell(args.slice(i + 1).map((w) => w.text).join(" "), "cmd") : ask("SHELL_UNLISTED")); }
  else if (["invoke-expression", "iex"].includes(n)) { const lit = args.filter((w) => !/^-command$/i.test(w.text)); out.push(!lit.length || lit.some((w) => w.dynamic) ? deny("INDIRECT_UNINSPECTABLE") : h.evaluateShell(lit.map((w) => w.text).join(" "), "powershell")); }
  else if (n === "eval") out.push(!args.length || args.some((w) => w.dynamic) ? deny("INDIRECT_UNINSPECTABLE") : h.evaluateShell(args.map((w) => w.text).join(" "), "bash"));
  else if (INTERPRETERS[n]) out.push(args.some((w) => INTERPRETERS[n].includes(w.text)) ? ask("INDIRECT_EXECUTION") : pos[0] ? h.scriptDecision(pos[0]) : ask("SHELL_UNLISTED"));
  else if (n === "find") out.push(findRule(args, paths, ctx));
  else if (ALWAYS_ASK.has(n)) out.push(ask("INDIRECT_EXECUTION"));
  else if (NETWORK.has(n)) out.push(networkRule(args, ctx));
  else if (PAID.has(n)) out.push(deny("PAID_INFERENCE"));
  else if (DEPLOY[n]) out.push(DEPLOY[n].includes(lc(pos[0] ?? "")) ? deny("PRODUCTION_DEPLOY") : ask("PRODUCTION_DEPLOY"));
  else if (AZ_CMDLET.test(n)) {
    const { verb, noun } = AZ_CMDLET.exec(n).groups;
    const entra = noun !== "az";
    out.push(["connect", "login"].includes(verb) ? deny("CREDENTIAL_SIGNIN") : ["get", "test", "find", "search", "show"].includes(verb) ? deny("AZURE_OPERATOR_ONLY") : deny(entra ? "ENTRA_WRITE" : "AZURE_WRITE"));
  }
  else if (CD.has(n)) out.push(...paths("read"));
  // A write cmdlet after | with no source path of its own acts on whatever comes down the pipe.
  else if (dialect === "powershell" && cmd.piped && (COPY.has(n) || WRITE_ALL.has(n) || WRITE_FIRST.has(n)) && !hasSourcePath(args)) out.push(deny("UNRESOLVED_PATH"));
  else if (COPY.has(n)) { const ps = pathArgs(args); out.push(...ps.slice(0, -1).map((p) => classifyPath(p, "read", ctx, ctx.policy, ctx.task)), ...(ps.length ? [classifyPath(ps[ps.length - 1], "write", ctx, ctx.policy, ctx.task)] : [])); }
  else if (WRITE_ALL.has(n)) out.push(...paths("write"));
  else if (WRITE_FIRST.has(n)) { const ps = pathArgs(args); out.push(...(ps.length ? [ps[0].includes(PLACEHOLDER) ? deny("UNRESOLVED_PATH") : classifyPath(ps[0], "write", ctx, ctx.policy, ctx.task)] : [])); }
  else if (n === "sed") out.push(sedRule(args, ctx));
  else if (["sort", "uniq", "tree"].includes(n)) out.push(outputFileRule(n, args, ctx));
  else if (PATTERN_FIRST.has(n)) out.push(...paths("read", { skipFirst: true }));
  else if (FILE_READ.has(n)) out.push(...paths("read"));
  else if (OUTPUT.has(n)) out.push(allow());
  else out.push(h.unlisted());
  return combine(out);
}
