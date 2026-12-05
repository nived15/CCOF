// Risk-based routing and human stop conditions (agentic A5, ADR-0062). Input: the result of classify() from
// harness/classify-change.mjs, so tiers and invariants have one source. Output: which specialists a task needs (never
// all of them by default), the order of the stages, which reviews may run in parallel, and where a person must decide.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { globToRegExp } from "../classify-change.mjs";

// The hook policy is the single list of protected paths; the stop uses the same list.
const HOOK_POLICY = JSON.parse(readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "hooks", "policy.json"), "utf8"));

const any = (files, globs) => files.some((f) => globs.some((g) => globToRegExp(g).test(f)));
const SECURITY_PATHS = [
  "src/resolver/**", "src/sync/**", "infra/gateway/**", "infra/staged/**", "admin/src/**", "client/**", "scripts/client/**",
  ".github/hooks/**", ".github/agents/**", ".github/workflows/**", "harness/hooks/**", "harness/isolation/**", "harness/agents/**",
];
const MONEY_PATHS = ["src/reconciler/**", "src/cost/**", "src/usage/**", "config/rate-card.json", "analytics/**", "admin/src/rate-cards.ts", "admin/src/chargeback.ts", "admin/src/history.ts", "admin/src/export.ts"];
const CONTRACT_PATHS = ["src/contracts/**", "config/**", "admin/openapi.yaml", "analytics/ledger.kql", "infra/staged/Staged.Resources.ps1"];
const DOC_PATHS = ["docs/**", "*.md"];

// Each stop names what a person must approve before work continues (rule 8, the tiers, ADR-0057 to ADR-0062).
export const STOP_RULES = [
  { id: "dependency", globs: ["package.json", "package-lock.json", "admin/package.json", "admin/package-lock.json", "client/package.json", "client/package-lock.json"], reason: "a dependency or manifest change" },
  { id: "workflow-or-charter", globs: [".github/workflows/**", ".ironclad/**"], reason: "a workflow or charter change" },
  { id: "protected-policy", globs: HOOK_POLICY.protectedPaths, reason: "a protected policy, register, golden or fixture change" },
  { id: "contract", globs: CONTRACT_PATHS, reason: "an architectural contract change" },
];
// PowerShell switches are case-insensitive, so these patterns are too. A switch needs a space or a separator before
// it ("re-apply" is a word, not a switch); git push and merge must be the subcommand, after git's global options.
// Commands often appear in backticks, quotes or brackets, or end a sentence, so those count as boundaries too.
const BEFORE = "(?:^|[\\s;|&(`'\"])";
const AFTER = "(?=[\\s;&|`'\".,)]|$)";
const SWITCH = (name) => new RegExp(`${BEFORE}-${name}\\b`, "i");
const OPERATIONS = [
  [SWITCH("Apply"), "a Stage -Apply run"], [SWITCH("MakeCurrent"), "making a gateway revision current"], [/Deploy-GatewayRevision/i, "a gateway deployment"],
  [new RegExp(`\\baz\\s+(?:[\\w.-]+\\s+){0,6}?(create|update|delete|set|add|remove|import|upload|upload-batch|restart|deploy|config-zip|purge|reset|start|stop|assign|grant|swap|sync)${AFTER}`, "i"), "an Azure write"],
  [/\baz\s+rest\b[^\n]*--method\s+['"]?(put|patch|post|delete)\b/i, "an Azure write"],
  [/CCOF_LIVE_(TESTS|SMOKE)['"]?\s*(?:=|,)\s*['"]?1/i, "live or paid traffic"], [/Test-OwnerSmoke/i, "paid smoke test"],
  [new RegExp(`\\bgit(?:\\s+(?:-C|-c|--git-dir|--work-tree)\\s+\\S+|\\s+--?[\\w-]+(?:=\\S+)?)*\\s+(push|merge)${AFTER}`, "i"), "a push or merge"],
];

export function stopConditions({ files = [], invariants = [], text = "", kind = "change", tier = null }) {
  const out = [];
  for (const r of STOP_RULES) if (any(files, r.globs)) out.push({ id: r.id, reason: r.reason });
  if (invariants.some((id) => id.startsWith("DATA-"))) out.push({ id: "contract", reason: "a DATA contract invariant is touched" });
  for (const [re, why] of OPERATIONS) if (re.test(text)) out.push({ id: "production-operation", reason: `the task text asks for ${why}` });
  if (kind === "release") out.push({ id: "release", reason: "a release decision is the owner's" });
  if (tier === "T3") out.push({ id: "t3-human-review", reason: "T3 needs human review and the live lab check" });
  const seen = new Set();
  return out.filter((s) => { const k = `${s.id}:${s.reason}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// classification: { tier, files: [{file, rules}], invariants: [{id}] }.
export function route(classification, { text = "", kind = "change" } = {}) {
  const files = classification.files.map((f) => f.file);
  const inv = classification.invariants.map((i) => i.id);
  const docsOnly = files.length > 0 && files.every((f) => DOC_PATHS.some((g) => globToRegExp(g).test(f)));
  const code = files.filter((f) => !DOC_PATHS.some((g) => globToRegExp(g).test(f)));
  const tier = classification.tier;
  const pick = [];
  const add = (role, reason) => { const e = pick.find((p) => p.role === role); if (e) { if (!e.reasons.includes(reason)) e.reasons.push(reason); } else pick.push({ role, reasons: [reason] }); };
  add("coordinator", "owns every task");
  if (["T2", "T3"].includes(tier)) add("solution-architect", `tier ${tier}`);
  if (any(files, CONTRACT_PATHS)) add("solution-architect", "a contract path");
  if (files.some((f) => f.startsWith("docs/adr/"))) add("solution-architect", "an ADR");
  for (const id of inv.filter((i) => i.startsWith("SEC-"))) add("security-reviewer", `touches ${id}`);
  if (any(files, SECURITY_PATHS)) add("security-reviewer", "identity, gateway, deployment, client or agent-permission paths");
  for (const id of inv.filter((i) => i.startsWith("MON-") || i === "DATA-02")) add("finops-specialist", `touches ${id}`);
  if (any(files, MONEY_PATHS)) add("finops-specialist", "pricing, budget, ledger or chargeback paths");
  if (code.length) add("test-designer", "code or test files change");
  if (code.length) add("implementer", "the single writer for code and tests");
  if (docsOnly || files.some((f) => f.startsWith("docs/") && !/^docs\/(STATUS|CHANGELOG)\.md$/.test(f))) add("documentation-specialist", docsOnly ? "a docs-only change" : "operator or design documents change");
  add("independent-reviewer", "every change is reviewed by a role that did not write it");
  const has = (r) => pick.some((p) => p.role === r);
  const investigators = ["solution-architect", "security-reviewer", "finops-specialist"].filter(has);
  const stops = stopConditions({ files, invariants: inv, text, kind, tier });
  const stages = [
    { id: "plan", roles: ["coordinator", ...investigators], parallel: investigators },
    ...(has("test-designer") ? [{ id: "define-tests", roles: ["test-designer"], parallel: [] }] : []),
    { id: "approve-packet", human: true, reason: "the owner approves the work packet and writes .env.agent/task.json" },
    ...(has("implementer") ? [{ id: "implement", roles: ["implementer"], parallel: [] }] : []),
    { id: "evaluate", roles: ["coordinator"], parallel: [], deterministic: "node harness/run-checks.mjs --base main" },
    ...(has("implementer") ? [{ id: "review", roles: ["independent-reviewer", ...investigators.filter((r) => r !== "solution-architect")], parallel: ["independent-reviewer", ...investigators.filter((r) => r !== "solution-architect")] }] : []),
    ...(has("documentation-specialist") ? [{ id: "document", roles: ["documentation-specialist"], parallel: [] }, { id: "final-review", roles: ["independent-reviewer"], parallel: [] }] : []),
    { id: "approve-merge", human: true, reason: "merge and release are the owner's decisions" },
  ];
  return { tier, invariants: inv, specialists: pick, skipped: ["solution-architect", "security-reviewer", "finops-specialist", "test-designer", "implementer", "documentation-specialist"].filter((r) => !has(r)), stages, stops };
}
