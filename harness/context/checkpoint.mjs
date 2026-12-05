// Work-packet checkpoints (agentic A4, ADR-0061, docs/harness/CONTEXT.md): the working memory a fresh session needs
// to resume a task without the old chat. Strict format: unknown keys are refused, so a checkpoint cannot carry a
// transcript or private reasoning; text is short; secrets are refused; every evidence line states a result. A
// decision that touches an invariant needs an accepted ADR and the owner's approval: agent memory never overrides
// harness/invariants.json or an accepted ADR. Checkpoints live in .env.agent/checkpoints/ (gitignored, owner
// decision); harness/context/checkpoint.example.json is the committed example.

import { globToRegExp } from "../classify-change.mjs";

export const CHECKPOINT_DIR = ".env.agent/checkpoints";
export const TIERS = ["T0", "T1", "T2", "T3"];
const LIST_KEYS = ["allowedPaths", "invariants", "acceptanceCriteria", "decisions", "completed", "evidence", "openIssues", "nextActions"];
const KEYS = ["schemaVersion", "taskId", "title", "baselineCommit", "branch", "updatedAt", "tier", ...LIST_KEYS];
const DECISION_KEYS = ["decision", "reason", "approvedBy", "adr", "invariants"];
const EVIDENCE_KEYS = ["command", "result", "date"];
const MAX_TEXT = 300;
const MAX_ITEMS = 40;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const RESULT = /^(PASS|FAIL|PARTIAL|NOT RUN)\b/;
const GLOB_CHARS = /^[A-Za-z0-9_.*?\/-]+$/;
// Common credential shapes. A match is refused; the value is never echoed.
const SECRET_SHAPES = [
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, /-----BEGIN [A-Z ]*PRIVATE KEY/, /AccountKey=/i, /SharedAccessSignature=/i,
  /\bsig=[A-Za-z0-9%]{20,}/, /\bgh[pousr]_[A-Za-z0-9]{20,}/, /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\b(?:password|passwd|client_secret|api[_-]?key|secret)\s*[=:]\s*\S{6,}/i,
];

const isText = (v) => typeof v === "string" && v.trim().length > 0 && v.length <= MAX_TEXT;
const unknownKeys = (obj, allowed) => Object.keys(obj).filter((k) => !allowed.includes(k));

// Register IDs named in free text, however written: any case; a dash, dot, colon, slash, hash, underscore or spaces
// between prefix and number; leading zeros; Unicode dashes and invisible format characters removed. A number after
// only spaces needs two digits, so "data 1" or "metadata 2" in a sentence is not an ID. This catches IDs, not
// intent: a decision can still describe a rule without naming it, so the owner reviews checkpoints.
export function namedInvariants(text, invariantIds) {
  const norm = String(text).normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").toUpperCase();
  const prefixes = [...new Set([...invariantIds].map((id) => id.split("-")[0]))].join("|");
  const re = new RegExp(`\\b(${prefixes})([\\s._:/#-]*)(\\d{1,3})(?!\\d)`, "g");
  const found = [...norm.matchAll(re)]
    .filter((m) => !(/^\s+$/.test(m[2]) && m[3].length < 2))
    .map((m) => `${m[1]}-${String(Number(m[3])).padStart(2, "0")}`);
  return [...new Set(found.filter((id) => invariantIds.has(id)))].sort();
}

function textProblems(where, value, out) {
  if (!isText(value)) out.push(`${where}: text of 1 to ${MAX_TEXT} characters`);
  else if (SECRET_SHAPES.some((re) => re.test(value))) out.push(`${where}: looks like a credential; remove it`);
}

// context: { invariantIds: Set<string>, adrs: Map<stem, { status }> }
export function checkpointProblems(cp, context) {
  const out = [];
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return ["checkpoint: a JSON object"];
  for (const k of unknownKeys(cp, KEYS)) out.push(`${k}: unknown key (no transcripts, reasoning or free notes)`);
  for (const k of KEYS) if (!(k in cp)) out.push(`${k}: required`);
  if (cp.schemaVersion !== 1) out.push("schemaVersion: must be 1");
  if (typeof cp.taskId !== "string" || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(cp.taskId)) out.push("taskId: lower-case letters, digits and hyphens");
  textProblems("title", cp.title, out);
  if (typeof cp.baselineCommit !== "string" || !/^[0-9a-f]{40}$/.test(cp.baselineCommit)) out.push("baselineCommit: a full 40-character commit SHA");
  if (typeof cp.branch !== "string" || !/^[A-Za-z0-9._/-]{1,100}$/.test(cp.branch)) out.push("branch: a branch name");
  if (typeof cp.updatedAt !== "string" || !DATE.test(cp.updatedAt)) out.push("updatedAt: YYYY-MM-DD");
  if (!TIERS.includes(cp.tier)) out.push(`tier: one of ${TIERS.join(", ")}`);
  for (const k of LIST_KEYS) {
    if (!(k in cp)) continue;
    if (!Array.isArray(cp[k])) { out.push(`${k}: a list`); continue; }
    if (cp[k].length > MAX_ITEMS) out.push(`${k}: at most ${MAX_ITEMS} items`);
  }
  const list = (k) => (Array.isArray(cp[k]) ? cp[k] : []);
  const tops = context.files ? new Set(context.files.map((f) => f.split("/")[0])) : null;
  // A glob that starts with a wildcard must match a tracked file; otherwise its first segment must exist.
  const rooted = (p) => {
    if (!context.files) return true;
    const first = p.split("/")[0];
    return /[*?]/.test(first) ? context.files.some((f) => globToRegExp(p).test(f)) : tops.has(first);
  };
  for (const [i, p] of list("allowedPaths").entries()) {
    const ok = typeof p === "string" && p.length > 0 && p.length <= 200 && GLOB_CHARS.test(p) && !p.startsWith("/")
      && !p.split("/").includes("..") && p.split("/").every((s) => s.length <= 80)
      && !SECRET_SHAPES.some((re) => re.test(p)) && rooted(p);
    if (!ok) out.push(`allowedPaths[${i}]: a repository-relative glob under an existing top-level folder (letters, digits, . _ - * ? /; at most 200 characters; no credential shapes)`);
  }
  if (list("allowedPaths").length === 0) out.push("allowedPaths: at least one path");
  for (const [i, id] of list("invariants").entries()) if (!context.invariantIds.has(id)) out.push(`invariants[${i}]: ${id} is not in harness/invariants.json`);
  for (const k of ["acceptanceCriteria", "completed", "openIssues", "nextActions"]) for (const [i, t] of list(k).entries()) textProblems(`${k}[${i}]`, t, out);
  if (list("acceptanceCriteria").length === 0) out.push("acceptanceCriteria: at least one");
  if (list("nextActions").length === 0) out.push("nextActions: at least one, so a new session knows where to start");
  for (const [i, d] of list("decisions").entries()) {
    const at = `decisions[${i}]`;
    if (!d || typeof d !== "object" || Array.isArray(d)) { out.push(`${at}: an object`); continue; }
    for (const k of unknownKeys(d, DECISION_KEYS)) out.push(`${at}.${k}: unknown key`);
    textProblems(`${at}.decision`, d.decision, out);
    textProblems(`${at}.reason`, d.reason, out);
    if (!["owner", "agent"].includes(d.approvedBy)) out.push(`${at}.approvedBy: owner or agent`);
    const touched = Array.isArray(d.invariants) ? d.invariants : [];
    if (d.invariants !== undefined && !Array.isArray(d.invariants)) out.push(`${at}.invariants: a list`);
    for (const id of touched) if (!context.invariantIds.has(id)) out.push(`${at}.invariants: ${id} is not in harness/invariants.json`);
    // An invariant named in the decision's own words counts too, so leaving out the list does not skip the rule.
    const named = namedInvariants(`${d.decision ?? ""} ${d.reason ?? ""}`, context.invariantIds);
    const all = [...new Set([...touched.filter((id) => context.invariantIds.has(id)), ...named])];
    if (d.adr !== undefined && !context.adrs.has(d.adr)) out.push(`${at}.adr: no ADR ${d.adr}`);
    if (all.length) {
      const adr = context.adrs.get(d.adr);
      if (!adr || adr.status !== "accepted") out.push(`${at}: a decision that touches ${all.join(", ")} needs an accepted ADR (agent memory never overrides an invariant)`);
      if (d.approvedBy !== "owner") out.push(`${at}: a decision that touches ${all.join(", ")} needs approvedBy "owner"`);
    }
  }
  for (const [i, e] of list("evidence").entries()) {
    const at = `evidence[${i}]`;
    if (!e || typeof e !== "object" || Array.isArray(e)) { out.push(`${at}: an object`); continue; }
    for (const k of unknownKeys(e, EVIDENCE_KEYS)) out.push(`${at}.${k}: unknown key`);
    textProblems(`${at}.command`, e.command, out);
    textProblems(`${at}.result`, e.result, out);
    if (isText(e.result) && !RESULT.test(e.result)) out.push(`${at}.result: start with PASS, FAIL, PARTIAL or NOT RUN, then the counts`);
    if (typeof e.date !== "string" || !DATE.test(e.date)) out.push(`${at}.date: YYYY-MM-DD`);
  }
  return out;
}
