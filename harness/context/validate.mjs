// Validation of the context system (agentic A4, ADR-0061): the context index, the bug register, the ADR register and
// the area instruction files. Pure: every function takes what it checks. tests/harness-context.test.ts and
// tests/harness-guidance.test.ts run them on the real files and on broken copies.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { globToRegExp } from "../classify-change.mjs";
import { adrProblems, citedAdrNumbers } from "./adr.mjs";

export const AREA_HEADINGS = ["Purpose", "Invariants", "Key files", "Decisions", "Past mistakes", "Checks", "Do not"];
export const FRONT_MATTER_KEYS = ["applyTo", "description", "name", "excludeAgent"];
// Code roots: every tracked file under these is covered by exactly one area file.
export const COVERED_ROOTS = ["src/", "admin/src/", "admin/ui-v3/", "client/", "scripts/client/", "analytics/", "infra/gateway/", "infra/staged/", "config/", "harness/", "tests/", "docs/"];
export const BUG_KINDS = ["defect", "test-gap", "wrong-assumption", "harness-defect", "environment", "docs"];
export const BUG_STATUS = ["fixed", "open"];
export const REVIEW = ["agent-proposed", "owner-reviewed"];
export const PROMOTION = ["covered", "candidate", "none"];
// Actions the hard rules forbid. A line in an area file that names one must also limit it ("never", "only", ...).
const FORBIDDEN_ACTIONS = /(-Apply\b|-MakeCurrent\b|CCOF_LIVE_TESTS=1|CCOF_LIVE_SMOKE=1|CCOF_UPDATE_GOLDEN=1|git push|--force\b|Test-OwnerSmoke)/;
const LIMITING = /\b(never|not|don't|no|only|without|leave|human|owner|stop)\b/i;
const SAFE_GLOB = /^[A-Za-z0-9_.*?\/-]+$/;
const HEX = /^[0-9a-f]{7,40}$/;

const matches = (file, globs) => globs.some((g) => globToRegExp(g).test(file));
const exists = (root, rel) => existsSync(path.join(root, rel));
function evidenceProblem(root, where, ev) {
  if (!ev?.file || !ev?.contains) return `${where}: evidence needs {file, contains}`;
  if (!exists(root, ev.file)) return `${where}: ${ev.file} does not exist`;
  if (!readFileSync(path.join(root, ev.file), "utf8").includes(ev.contains)) return `${where}: ${ev.file} does not contain "${ev.contains}"`;
  return null;
}

// Area instruction files: front matter, globs, headings, overlap, coverage, hard-rule wording.
export function areaProblems(areas, files, { maxChars = 6000 } = {}) {
  const out = [];
  for (const a of areas) {
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(a.text);
    if (!fm) { out.push(`${a.file}: no front matter`); continue; }
    for (const line of fm[1].split(/\r?\n/).filter((l) => l.trim())) {
      const key = /^([A-Za-z]+):/.exec(line)?.[1];
      if (!key || !FRONT_MATTER_KEYS.includes(key)) out.push(`${a.file}: unsupported front matter line "${line.trim()}"`);
    }
    if (!a.applyTo.length) out.push(`${a.file}: applyTo is empty`);
    for (const g of a.applyTo) {
      if (!SAFE_GLOB.test(g) || g.startsWith("/") || g.startsWith("./") || g.includes("//")) out.push(`${a.file}: unsupported applyTo glob "${g}"`);
      else if (!files.some((f) => globToRegExp(g).test(f))) out.push(`${a.file}: applyTo glob "${g}" matches no file`);
    }
    for (const h of AREA_HEADINGS) if (!a.headings.includes(h)) out.push(`${a.file}: missing heading "## ${h}"`);
    if (!a.checks.length) out.push(`${a.file}: no commands in the code block under "## Checks"`);
    if (a.text.length > maxChars) out.push(`${a.file}: ${a.text.length} characters, over the ${maxChars} budget`);
    for (const line of a.text.split(/\r?\n/)) {
      if (FORBIDDEN_ACTIONS.test(line) && !LIMITING.test(line)) out.push(`${a.file}: names a forbidden action without limiting it: "${line.trim().slice(0, 80)}"`);
    }
  }
  for (const f of files) {
    const hits = areas.filter((a) => matches(f, a.applyTo)).map((a) => a.file);
    if (hits.length > 1) out.push(`${f}: more than one area file applies (${hits.join(", ")})`);
    else if (!hits.length && COVERED_ROOTS.some((r) => f.startsWith(r))) out.push(`${f}: no area file applies`);
  }
  return out;
}

// ADR citations in area files: every number exists or is declared unpublished; a shared number names its file; a
// decision that is not accepted says so on the same line.
export function areaAdrProblems(areas, adrs, index) {
  const out = [];
  const known = new Set([...adrs.map((a) => a.number), ...(index.unpublishedAdrNumbers?.numbers ?? [])]);
  const shared = new Map((index.duplicateAdrNumbers ?? []).map((d) => [d.number, d.files]));
  for (const a of areas) {
    for (const line of a.text.split(/\r?\n/)) {
      for (const n of citedAdrNumbers(line)) {
        if (!known.has(n)) { out.push(`${a.file}: cites ADR-${n}, which does not exist`); continue; }
        if (shared.has(n) && !shared.get(n).some((stem) => line.includes(stem))) out.push(`${a.file}: ADR-${n} is shared; name the file (${shared.get(n).join(" or ")}) on the same line`);
        const adr = adrs.find((x) => x.number === n);
        if (adr && !shared.has(n) && adr.status !== "accepted" && !line.toLowerCase().includes(adr.status)) out.push(`${a.file}: ADR-${n} is ${adr.status}; say so on the same line`);
      }
    }
  }
  return out;
}

export function indexProblems(ctx) {
  const { root, index, bugs, register, adrs, areas, files } = ctx;
  const out = [];
  const invIds = new Set(register.invariants.map((i) => i.id));
  const stems = new Set(adrs.map((a) => a.stem));
  const riskIds = new Set(index.risks.map((r) => r.id));
  const compIds = index.components.map((c) => c.id);
  const tasksDir = path.join(root, "harness", "evals", "tasks");
  if (new Set(compIds).size !== compIds.length) out.push("components: duplicate id");
  for (const c of index.components) {
    const at = `component ${c.id}`;
    if (!areas.some((a) => a.file === c.instructions)) out.push(`${at}: instructions ${c.instructions} is not an area file`);
    for (const k of ["docs", "procedures"]) for (const d of c[k] ?? []) if (!exists(root, d)) out.push(`${at}: ${k} ${d} does not exist`);
    for (const s of c.adrs ?? []) if (!stems.has(s)) out.push(`${at}: no ADR ${s}`);
    for (const r of c.risks ?? []) if (!riskIds.has(r)) out.push(`${at}: unknown risk ${r}`);
  }
  for (const a of areas) if (!index.components.some((c) => c.instructions === a.file)) out.push(`${a.file}: no component in the context index`);
  if (riskIds.size !== index.risks.length) out.push("risks: duplicate id");
  for (const r of index.risks) { const p = evidenceProblem(root, `risk ${r.id}`, r.evidence); if (p) out.push(p); }
  for (const d of index.duplicateAdrNumbers ?? []) {
    for (const [stem, tests] of Object.entries(d.tests ?? {})) {
      for (const t of tests) {
        if (!exists(root, t)) out.push(`duplicate ADR ${stem}: test ${t} does not exist`);
        else if (!readFileSync(path.join(root, t), "utf8").includes(`ADR-${d.number}`)) out.push(`duplicate ADR ${stem}: ${t} does not cite ADR-${d.number}`);
      }
    }
  }
  for (const r of index.adrRelations ?? []) { const p = evidenceProblem(root, `relation ${r.from} ${r.kind} ${r.to}`, r.evidence); if (p) out.push(p); }
  const texts = Object.fromEntries(adrs.map((a) => [a.stem, readFileSync(path.join(root, a.file), "utf8")]));
  out.push(...adrProblems(adrs, index, texts));
  for (const inv of register.invariants) for (const s of inv.sources.filter((x) => x.startsWith("docs/adr/"))) if (!stems.has(path.basename(s, ".md"))) out.push(`${inv.id}: source ${s} is not an ADR`);

  const bugIds = bugs.map((b) => b.id);
  if (new Set(bugIds).size !== bugIds.length) out.push("bugs: duplicate id");
  for (const b of bugs) {
    const at = `bug ${b.id}`;
    if (!compIds.includes(b.component)) out.push(`${at}: unknown component ${b.component}`);
    if (!BUG_KINDS.includes(b.kind)) out.push(`${at}: kind must be one of ${BUG_KINDS.join(", ")}`);
    if (!BUG_STATUS.includes(b.status)) out.push(`${at}: status must be fixed or open`);
    if (!REVIEW.includes(b.review)) out.push(`${at}: review must be agent-proposed or owner-reviewed`);
    if (!PROMOTION.includes(b.promotion)) out.push(`${at}: promotion must be covered, candidate or none`);
    for (const k of ["title", "observed", "expected", "rootCause", "limitations"]) if (typeof b[k] !== "string" || !b[k].trim()) out.push(`${at}: ${k} is required`);
    for (const id of b.invariants ?? []) if (!invIds.has(id)) out.push(`${at}: unknown invariant ${id}`);
    for (const f of [...(b.fixFiles ?? []), ...(b.regressionTests ?? [])]) if (!exists(root, f)) out.push(`${at}: ${f} does not exist`);
    if (b.status === "fixed" && !(b.regressionTests ?? []).length && b.promotion !== "candidate") out.push(`${at}: a fixed bug names its regression test, or is a promotion candidate`);
    if (b.promotion === "covered" && !(b.regressionTests ?? []).length && !b.evalTask) out.push(`${at}: covered needs a regression test or an eval task`);
    if (b.evalTask && !existsSync(path.join(tasksDir, `${b.evalTask}.json`))) out.push(`${at}: eval task ${b.evalTask} does not exist`);
    if (b.releaseCommit !== null && !HEX.test(String(b.releaseCommit))) out.push(`${at}: releaseCommit is a commit SHA or null`);
    for (const s of b.sourceCommits ?? []) if (!HEX.test(s)) out.push(`${at}: source commit ${s} is not a SHA`);
    if (!(b.evidence ?? []).length) out.push(`${at}: at least one evidence citation`);
    for (const [i, ev] of (b.evidence ?? []).entries()) { const p = evidenceProblem(root, `${at} evidence[${i}]`, ev); if (p) out.push(p); }
  }
  if (!files.includes("harness/context/index.json")) out.push("harness/context/index.json is not tracked or present");
  return out;
}

// Bug learning: an area file's "Past mistakes" names every bug record of its area by ID.
export function bugCitationProblems(components, areas, bugs) {
  const out = [];
  for (const b of bugs) {
    const comp = components.find((c) => c.id === b.component);
    const area = comp && areas.find((a) => a.file === comp.instructions);
    if (!area) continue;
    const section = area.text.split(/\r?\n## Past mistakes\r?\n/)[1]?.split(/\r?\n## /)[0] ?? "";
    if (!new RegExp(`\\b${b.id.replace(/[-]/g, "\\-")}\\b`).test(section)) out.push(`${area.file}: "## Past mistakes" does not name bug ${b.id}`);
  }
  return out;
}