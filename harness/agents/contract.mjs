// Delegation and return contract (agentic A5, ADR-0062, docs/harness/ORCHESTRATION.md). A coordinator hands a specialist a
// packet; the specialist hands back a bounded, attributable result. Unknown keys are refused, so no packet or result
// carries a transcript or private reasoning. Pure functions; `files` (tracked paths) lets path checks run offline.

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { globToRegExp } from "../classify-change.mjs";
import { validateTask } from "../hooks/policy/task-context.mjs";

export const PACKET_KEYS = ["schemaVersion", "taskId", "parentTaskId", "role", "stage", "objective", "baselineCommit", "tier", "invariants", "allowedPaths", "tools", "context", "resultFormat", "workspace", "integrationOwner", "reviews"];
export const RETURN_KEYS = ["schemaVersion", "taskId", "role", "outcome", "findings", "evidenceRefs", "assumptions", "requiredValidation", "recommendedAction", "blockers", "changedFiles"];
const FINDING_KEYS = ["id", "severity", "claim", "evidence", "invariant"];
export const OUTCOMES = ["complete", "partial", "blocked", "failed"];
export const SEVERITIES = ["blocker", "concern", "note"];
export const REVIEW_VERDICTS = ["approve", "changes-needed", "stop-and-ask"];
const TIERS = ["T0", "T1", "T2", "T3"];
export const STAGES = ["plan", "define-tests", "implement", "evaluate", "review", "document", "final-review"];
// Each role works only in its own stages, so a stage label cannot make two writers look sequential.
export const ROLE_STAGES = {
  coordinator: STAGES, "solution-architect": ["plan", "review"], "security-reviewer": ["plan", "review"], "finops-specialist": ["plan", "review"],
  "test-designer": ["define-tests"], "independent-reviewer": ["review", "final-review"], implementer: ["implement"], "documentation-specialist": ["document"],
};
const TASK_ID = /^[a-z0-9][a-z0-9-]{2,63}$/;
const GLOB = /^[A-Za-z0-9_.*?\/-]{1,200}$/;
const EVIDENCE = /^([A-Za-z0-9_.\/-]+):(\d+)(?:-(\d+))?$|^(?:command|test|doc): .{3,}$/;

const unknownKeys = (o, keys) => Object.keys(o).filter((k) => !keys.includes(k));
const text = (v, max) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const list = (o, k) => (Array.isArray(o[k]) ? o[k] : []);

export function packetProblems(p, { registry, invariantIds, files }) {
  const out = [];
  if (!p || typeof p !== "object" || Array.isArray(p)) return ["packet: a JSON object"];
  const max = registry.limits.maxText;
  for (const k of unknownKeys(p, PACKET_KEYS)) out.push(`packet.${k}: unknown key`);
  for (const k of ["schemaVersion", "taskId", "role", "objective", "baselineCommit", "tier", "invariants", "allowedPaths", "tools", "context", "resultFormat"]) if (!Object.hasOwn(p, k)) out.push(`packet.${k}: required`);
  for (const k of ["invariants", "allowedPaths", "tools"]) if (Object.hasOwn(p, k) && !Array.isArray(p[k])) out.push(`packet.${k}: a list`);
  if (p.schemaVersion !== 1) out.push("packet.schemaVersion: must be 1");
  if (!TASK_ID.test(String(p.taskId ?? ""))) out.push("packet.taskId: lower-case letters, digits and hyphens");
  const role = registry.roles.find((r) => r.id === p.role);
  if (!role) out.push(`packet.role: unknown role "${p.role}"`);
  if (!text(p.objective, max)) out.push(`packet.objective: text of 1 to ${max} characters`);
  if (!/^[0-9a-f]{40}$/.test(String(p.baselineCommit ?? ""))) out.push("packet.baselineCommit: a full 40-character SHA");
  if (!TIERS.includes(p.tier)) out.push("packet.tier: T0 to T3");
  for (const id of list(p, "invariants")) if (!invariantIds.has(id)) out.push(`packet.invariants: ${id} is not in harness/invariants.json`);
  if (!list(p, "allowedPaths").length) out.push("packet.allowedPaths: at least one");
  for (const g of list(p, "allowedPaths")) {
    if (!GLOB.test(String(g)) || String(g).startsWith("/") || String(g).split("/").includes("..")) out.push(`packet.allowedPaths: "${String(g).slice(0, 40)}" is not a repository glob`);
    else if (files && !files.some((f) => globToRegExp(g).test(f)) && !files.some((f) => f.startsWith(`${String(g).split("/*")[0].replace(/\/[^/]*$/, "")}/`))) out.push(`packet.allowedPaths: "${g}" matches nothing in the repository`);
  }
  if (role) {
    for (const t of list(p, "tools")) if (!role.tools.includes(t)) out.push(`packet.tools: role ${role.id} may not have "${t}"`);
    if (!role.writes && list(p, "tools").includes("edit")) out.push(`packet.tools: ${role.id} is read-only`);
  }
  if (!p.context || typeof p.context !== "object" || !Array.isArray(p.context.refs) || !p.context.refs.length) out.push("packet.context: {manifest, refs[]} with at least one reference");
  else {
    if (p.context.manifest !== undefined && !/^node harness\/context\/get-context\.mjs /.test(String(p.context.manifest))) out.push("packet.context.manifest: a get-context.mjs command");
    for (const r of p.context.refs) if (typeof r !== "string" || r.length > 200) out.push("packet.context.refs: short references (paths, IDs or anchors)");
    for (const k of Object.keys(p.context)) if (!["manifest", "refs"].includes(k)) out.push(`packet.context.${k}: unknown key (link context, do not paste it)`);
  }
  if (p.stage !== undefined && !STAGES.includes(p.stage)) out.push(`packet.stage: one of ${STAGES.join(", ")}`);
  else if (p.stage !== undefined && role && !ROLE_STAGES[role.id].includes(p.stage)) out.push(`packet.stage: ${role.id} runs only in ${ROLE_STAGES[role.id].join(", ")}`);
  if (p.resultFormat !== "ccof-return-v1") out.push('packet.resultFormat: "ccof-return-v1"');
  if (p.workspace !== undefined && p.workspace !== "shared" && !/^isolated:[A-Za-z0-9_.\/-]{1,120}$/.test(String(p.workspace))) out.push('packet.workspace: "shared" or "isolated:<folder>"');
  if (String(p.workspace ?? "").startsWith("isolated:") && !registry.roles.some((r) => r.id === p.integrationOwner)) out.push("packet.integrationOwner: an isolated workspace needs a role that integrates it");
  if (p.reviews !== undefined) {
    if (role?.id !== "independent-reviewer") out.push("packet.reviews: only the independent reviewer reviews another task");
    else if (!p.reviews || !TASK_ID.test(String(p.reviews.taskId)) || !registry.roles.some((r) => r.id === p.reviews.role)) out.push("packet.reviews: {taskId, role} of the reviewed work");
    else if (p.reviews.taskId === p.taskId || p.reviews.role === "independent-reviewer") out.push("packet.reviews: a reviewer never reviews its own task");
  }
  return out;
}

// A path:line reference must name a tracked file inside the repository, with lines that exist.
function evidenceProblem(ref, root, files) {
  if (typeof ref !== "string" || !EVIDENCE.test(ref)) return `"${String(ref).slice(0, 60)}" is not path:line or "command: ...", "test: ...", "doc: ..."`;
  const m = /^([A-Za-z0-9_.\/-]+):(\d+)(?:-(\d+))?$/.exec(ref);
  if (m && !/^(command|test|doc)$/.test(m[1])) {
    if (m[1].startsWith("/") || m[1].split("/").includes("..")) return `${m[1]} is outside the repository`;
    const full = path.join(root, m[1]);
    if (files ? !files.includes(m[1]) : !(existsSync(full) && statSync(full).isFile())) return `${m[1]} is not a tracked file`;
    const lines = readFileSync(path.join(root, m[1]), "utf8").split(/\r?\n/).length;
    const [start, end] = [Number(m[2]), Number(m[3] ?? m[2])];
    if (end < start) return `${m[1]}:${m[2]}-${m[3]} is not a range (end before start)`;
    if (start < 1 || start > lines) return `${m[1]} has no line ${m[2]}`;
    if (end > lines) return `${m[1]} has no line ${end}`;
  }
  return null;
}

export function returnProblems(r, packet, { registry, invariantIds, root, files }) {
  const out = [];
  if (!r || typeof r !== "object" || Array.isArray(r)) return ["return: a JSON object"];
  const L = registry.limits;
  for (const k of unknownKeys(r, RETURN_KEYS)) out.push(`return.${k}: unknown key (bounded summary only, no transcript)`);
  for (const k of ["schemaVersion", "taskId", "role", "outcome", "findings", "evidenceRefs", "assumptions", "requiredValidation", "recommendedAction", "blockers"]) if (!Object.hasOwn(r, k)) out.push(`return.${k}: required`);
  for (const k of ["findings", "evidenceRefs", "assumptions", "requiredValidation", "blockers", "changedFiles"]) if (Object.hasOwn(r, k) && !Array.isArray(r[k])) out.push(`return.${k}: a list`);
  if (r.schemaVersion !== 1) out.push("return.schemaVersion: must be 1");
  if (r.taskId !== packet.taskId) out.push("return.taskId: must match the packet (attribution)");
  if (r.role !== packet.role) out.push("return.role: must match the packet (attribution)");
  if (!OUTCOMES.includes(r.outcome)) out.push(`return.outcome: one of ${OUTCOMES.join(", ")}`);
  const findings = list(r, "findings");
  if (findings.length > L.maxFindings) out.push(`return.findings: at most ${L.maxFindings}`);
  for (const [i, f] of findings.entries()) {
    const at = `return.findings[${i}]`;
    if (!f || typeof f !== "object") { out.push(`${at}: an object`); continue; }
    for (const k of unknownKeys(f, FINDING_KEYS)) out.push(`${at}.${k}: unknown key`);
    if (!SEVERITIES.includes(f.severity)) out.push(`${at}.severity: ${SEVERITIES.join(", ")}`);
    if (!text(f.claim, L.maxText)) out.push(`${at}.claim: text of 1 to ${L.maxText} characters`);
    if (!Array.isArray(f.evidence) || !f.evidence.length) out.push(`${at}.evidence: at least one reference`);
    for (const e of f.evidence ?? []) { const p = evidenceProblem(e, root, files); if (p) out.push(`${at}.evidence: ${p}`); }
    if (f.invariant !== undefined && f.invariant !== null && !invariantIds.has(f.invariant)) out.push(`${at}.invariant: ${f.invariant} is not in the register`);
  }
  for (const e of list(r, "evidenceRefs")) { const p = evidenceProblem(e, root, files); if (p) out.push(`return.evidenceRefs: ${p}`); }
  for (const k of ["assumptions", "requiredValidation", "blockers"]) {
    if (list(r, k).length > L.maxListItems) out.push(`return.${k}: at most ${L.maxListItems}`);
    for (const t of list(r, k)) if (!text(t, L.maxText)) out.push(`return.${k}: text of 1 to ${L.maxText} characters`);
  }
  if (!text(r.recommendedAction, L.maxText)) out.push("return.recommendedAction: required text");
  if (r.outcome === "blocked" && !list(r, "blockers").length) out.push("return.blockers: a blocked outcome names its blockers");
  const role = registry.roles.find((x) => x.id === packet.role);
  if (role && !role.writes && r.changedFiles !== undefined) out.push(`return.changedFiles: ${role.id} is read-only and changes nothing`);
  if (role?.writes && !Object.hasOwn(r, "changedFiles")) out.push("return.changedFiles: required for a writer");
  if (role?.writes) for (const f of list(r, "changedFiles")) if (!list(packet, "allowedPaths").some((g) => globToRegExp(g).test(f))) out.push(`return.changedFiles: ${f} is outside the packet's allowedPaths`);
  if (role?.id === "independent-reviewer" && !REVIEW_VERDICTS.some((v) => String(r.recommendedAction).startsWith(v))) out.push(`return.recommendedAction: a review starts with ${REVIEW_VERDICTS.join(", ")}`);
  if (role?.id === "independent-reviewer" && packet.reviews && r.taskId === packet.reviews.taskId) out.push("return: a reviewer may not approve its own work");
  return out;
}

// The A2 task file for an approved writer packet. The owner approves; this only formats, then checks the result with
// the A2 hook validator, so the owner never gets a file the hooks would refuse. No approval, no file.
export function taskFromPacket(packet, approval, ctx = defaultContext()) {
  if (!approval || approval.approvedBy !== "owner" || !/^\d{4}-\d{2}-\d{2}$/.test(String(approval.approvedAt))) throw new Error("only the owner's dated approval turns a packet into a task file");
  if (!ctx.registry.roles.find((r) => r.id === packet?.role)?.writes) throw new Error("only a writer packet becomes a task file");
  const problems = packetProblems(packet, ctx);
  if (problems.length) throw new Error(`the packet has problems: ${problems.slice(0, 3).join("; ")}`);
  const task = {
    schemaVersion: 1, taskId: packet.taskId, phase: approval.phase ?? packet.parentTaskId ?? packet.taskId, baselineCommit: packet.baselineCommit,
    approvedBy: "owner", approvedAt: approval.approvedAt, writePaths: [...packet.allowedPaths],
    approvedProtectedPaths: [...(approval.approvedProtectedPaths ?? [])], shell: "allowlist", network: "none", goldenUpdate: false,
  };
  const checked = validateTask(task);
  if (checked.problems?.length) throw new Error(`the A2 hooks would refuse this task file: ${checked.problems.join("; ")}`);
  return task;
}

function defaultContext() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
  const read = (f) => JSON.parse(readFileSync(path.join(root, f), "utf8"));
  return { registry: read("harness/agents/roles.json"), invariantIds: new Set(read("harness/invariants.json").invariants.map((i) => i.id)) };
}