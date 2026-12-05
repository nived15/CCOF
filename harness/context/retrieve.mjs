// Focused context retrieval (agentic A4, ADR-0061, docs/harness/CONTEXT.md). Given task paths and/or invariant IDs,
// returns a manifest that links the rules, decisions, history and checks that apply, each with the reason it was
// included, and counts what was left out. Deterministic: no model, no network, no index of document text, sorted
// output. Reads the single sources; copies nothing into a second store.

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { classify, globToRegExp } from "../classify-change.mjs";
import { adrView, readAdrs } from "./adr.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const GLOBAL_INSTRUCTIONS = ".github/copilot-instructions.md";
export const HISTORY_FILES = ["docs/CHANGELOG.md", "docs/STATUS.md", "docs/UNKNOWNS.md"];
const readJson = (root, rel) => JSON.parse(readFileSync(path.join(root, rel), "utf8"));
const matches = (file, globs) => globs.some((g) => globToRegExp(g).test(file));
const sorted = (xs) => [...new Set(xs)].sort();

// An area file: applyTo globs from the front matter, and the commands in the code block under "## Checks".
export function parseArea(rel, text) {
  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const applyLine = fm ? fm[1].split(/\r?\n/).find((l) => /^applyTo:/.test(l)) : undefined;
  const applyTo = applyLine ? applyLine.replace(/^applyTo:\s*/, "").replace(/^["']|["']$/g, "").split(",").map((g) => g.trim()).filter(Boolean) : [];
  const section = text.split(/\r?\n## Checks\r?\n/)[1]?.split(/\r?\n## /)[0] ?? "";
  const block = /```[a-z]*\r?\n([\s\S]*?)```/.exec(section)?.[1] ?? "";
  const checks = block.split(/\r?\n/).map((l) => l.replace(/\s+#\s.*$/, "").trim()).filter(Boolean);
  const headings = [...text.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]);
  return { file: rel, applyTo, checks, headings, text };
}

export function readAreas(root) {
  const dir = path.join(root, ".github", "instructions");
  return readdirSync(dir).filter((f) => f.endsWith(".instructions.md")).sort()
    .map((f) => parseArea(`.github/instructions/${f}`, readFileSync(path.join(dir, f), "utf8")));
}

export function trackedFiles(root) {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" })
    .split(/\r?\n/).filter(Boolean);
}

export function loadContext(root = ROOT) {
  const register = readJson(root, "harness/invariants.json");
  const index = readJson(root, "harness/context/index.json");
  const adrs = readAdrs(root);
  const areas = readAreas(root);
  const components = index.components.map((c) => ({ ...c, area: areas.find((a) => a.file === c.instructions) }));
  return {
    root, register, index, adrs, areas, components,
    tiers: readJson(root, "harness/tiers.json"),
    bugs: readJson(root, "harness/context/bugs.json").bugs,
    adrById: adrView(adrs, index.adrRelations ?? []),
    files: trackedFiles(root),
  };
}

// Invariants whose code (not ADR) sources fall inside the given globs: the rule tests/harness-guidance.test.ts uses.
export function ownedInvariants(register, globs) {
  return register.invariants.filter((i) => i.sources.some((s) => !s.startsWith("docs/adr/") && matches(s, globs))).map((i) => i.id);
}

function add(map, key, reason, extra = {}) {
  const item = map.get(key) ?? { ...extra, reasons: [] };
  if (!item.reasons.includes(reason)) item.reasons.push(reason);
  map.set(key, item);
}

// query: { paths?: string[], invariants?: string[] }. Paths may be files or globs; globs expand to tracked files.
export function retrieve(ctx, query) {
  const ids = new Set(ctx.register.invariants.map((i) => i.id));
  const requested = sorted(query.invariants ?? []);
  const unknown = requested.filter((id) => !ids.has(id));
  if (unknown.length) throw new Error(`unknown invariant: ${unknown.join(", ")} (see harness/invariants.json)`);
  const raw = sorted((query.paths ?? []).map((p) => p.replace(/\\/g, "/").replace(/^\.\//, "")));
  const files = sorted(raw.flatMap((p) => (p.includes("*") ? ctx.files.filter((f) => globToRegExp(p).test(f)) : [p])));
  const cls = files.length ? classify(files, ctx.tiers, ctx.register) : { tier: null, unmatched: [], ambiguous: [], invariants: [], checks: { required: [], manual: [] } };

  const comps = new Map();
  for (const c of ctx.components) {
    const hit = files.filter((f) => matches(f, c.area?.applyTo ?? []));
    if (hit.length) add(comps, c.id, `matches ${hit.slice(0, 3).join(", ")}${hit.length > 3 ? ` and ${hit.length - 3} more` : ""}`);
    for (const id of requested) if (ownedInvariants(ctx.register, c.area?.applyTo ?? []).includes(id)) add(comps, c.id, `owns ${id}`);
  }
  const comp = (id) => ctx.components.find((c) => c.id === id);
  // An area matched by a path loads fully. An area matched only because it owns a requested invariant adds its
  // instruction file; that invariant's own sources, ADRs and tests are listed already.
  const full = [...comps.keys()].filter((id) => files.some((f) => matches(f, comp(id).area?.applyTo ?? [])));

  const invs = new Map();
  for (const i of cls.invariants) {
    if (i.viaSource.length) add(invs, i.id, `${i.viaSource.join(", ")} is a source`);
    if (i.viaTest.length) add(invs, i.id, `${i.viaTest.join(", ")} protects it`);
  }
  for (const id of requested) add(invs, id, "requested");
  for (const id of full) for (const inv of ownedInvariants(ctx.register, comp(id).area.applyTo)) add(invs, inv, `owned by area ${id}`);
  const focus = new Set([...cls.invariants.map((i) => i.id), ...requested]);

  const adrs = new Map();
  for (const id of full) for (const stem of comp(id).adrs) add(adrs, stem, `decision for area ${id}`);
  for (const id of invs.keys()) {
    const inv = ctx.register.invariants.find((i) => i.id === id);
    for (const s of inv.sources.filter((x) => x.startsWith("docs/adr/"))) add(adrs, path.basename(s, ".md"), `source of ${id}`);
  }
  for (const stem of [...adrs.keys()]) {
    const a = ctx.adrById.get(stem);
    if (!a) throw new Error(`context index names ADR ${stem}, which does not exist (run node --test tests/harness-context.test.ts)`);
    for (const newer of [...a.supersededBy, ...a.partlySupersededBy, ...a.correctedBy]) add(adrs, newer, `newer decision on ${stem}`);
  }

  const bugs = new Map();
  for (const b of ctx.bugs) {
    if (full.includes(b.component)) add(bugs, b.id, `area ${b.component}`);
    for (const id of b.invariants) if (focus.has(id)) add(bugs, b.id, `affects ${id}`);
  }
  const gaps = new Map((ctx.register.knownGaps ?? []).map((g) => [g.id, g.reason]));
  const risks = new Map();
  for (const id of full) for (const r of comp(id).risks) add(risks, r, `open in area ${id}`);
  for (const id of invs.keys()) if (gaps.has(id)) add(risks, `gap:${id}`, `known gap of ${id}`);

  const docs = new Map();
  const procedures = new Map();
  for (const id of full) {
    for (const d of comp(id).docs) add(docs, d, `area ${id}`);
    for (const d of comp(id).procedures) add(procedures, d, `area ${id}`);
  }
  const areaChecks = new Map();
  for (const id of full) for (const c of comp(id).area.checks) add(areaChecks, c, `area ${id}`);

  const listOf = (m, f = (k, v) => ({ id: k, ...v })) => [...m].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => f(k, v));
  return {
    query: { paths: raw, invariants: requested },
    tier: cls.tier,
    unmatched: cls.unmatched,
    ambiguous: cls.ambiguous,
    instructions: [{ file: GLOBAL_INSTRUCTIONS, reasons: ["always loaded"] }, ...listOf(comps, (k, v) => ({ file: comp(k).instructions, reasons: v.reasons }))],
    components: listOf(comps, (k, v) => ({ id: k, name: comp(k).name, reasons: v.reasons })),
    invariants: listOf(invs, (k, v) => {
      const inv = ctx.register.invariants.find((i) => i.id === k);
      return { id: k, statement: inv.statement, coverage: inv.coverage, knownGap: gaps.get(k) ?? null, focus: focus.has(k), protectedBy: inv.protectedBy, reasons: v.reasons };
    }),
    adrs: listOf(adrs, (k, v) => {
      const a = ctx.adrById.get(k);
      const notes = [];
      if (a.status !== "accepted") notes.push(`status is ${a.status}: not an accepted decision`);
      if (a.pending) notes.push("status line says pending");
      if (a.supersededBy.length) notes.push(`superseded by ${a.supersededBy.join(", ")}: do not follow it`);
      if (a.partlySupersededBy.length) notes.push(`partly superseded by ${a.partlySupersededBy.join(", ")}`);
      if (a.correctedBy.length) notes.push(`corrected by ${a.correctedBy.join(", ")}`);
      if ((ctx.index.duplicateAdrNumbers ?? []).some((d) => d.files.includes(k))) notes.push(`number ${a.number} is shared: cite the file name`);
      return { stem: k, file: a.file, title: a.title, status: a.status, notes, reasons: v.reasons };
    }),
    bugs: listOf(bugs, (k, v) => {
      const b = ctx.bugs.find((x) => x.id === k);
      return { id: k, title: b.title, status: b.status, review: b.review, regressionTests: b.regressionTests, evalTask: b.evalTask, reasons: v.reasons };
    }),
    risks: listOf(risks, (k, v) => {
      if (k.startsWith("gap:")) return { id: k.slice(4), summary: `invariant register known gap: ${gaps.get(k.slice(4))}`, evidence: "harness/invariants.json", reasons: v.reasons };
      const r = ctx.index.risks.find((x) => x.id === k);
      return { id: k, summary: r.summary, evidence: r.evidence.file, reasons: v.reasons };
    }),
    docs: listOf(docs, (k, v) => ({ file: k, reasons: v.reasons })),
    procedures: listOf(procedures, (k, v) => ({ file: k, reasons: v.reasons })),
    checks: {
      tier: cls.checks.required.map((c) => `${c.tier} ${c.id}: ${c.run}`),
      area: listOf(areaChecks, (k, v) => ({ run: k, reasons: v.reasons })),
      manual: cls.checks.manual.map((c) => `${c.tier} ${c.id}: ${c.manual}`),
    },
    notLoaded: {
      areas: `${ctx.components.length - comps.size} of ${ctx.components.length}`,
      adrs: `${ctx.adrs.length - [...adrs.keys()].filter((k) => ctx.adrById.has(k)).length} of ${ctx.adrs.length}`,
      bugs: `${ctx.bugs.length - bugs.size} of ${ctx.bugs.length}`,
      risks: `${ctx.index.risks.length - [...risks.keys()].filter((k) => !k.startsWith("gap:")).length} of ${ctx.index.risks.length}`,
      history: HISTORY_FILES,
    },
  };
}

const reasons = (r) => `  (${r.join("; ")})`;
export function formatManifest(m) {
  const out = [];
  const q = [m.query.paths.length ? `paths ${m.query.paths.join(" ")}` : "", m.query.invariants.length ? `invariants ${m.query.invariants.join(" ")}` : ""].filter(Boolean).join(", ");
  out.push(`CCOF context for ${q}`, `Tier: ${m.tier ?? "none (no paths)"}${m.unmatched.length ? `; unmatched: ${m.unmatched.join(", ")}` : ""}${m.ambiguous.length ? "; ambiguous files: run the classifier" : ""}`);
  const section = (title, items, line) => { out.push("", `${title} (${items.length})`); for (const i of items) out.push(line(i)); };
  section("Read first", m.instructions, (i) => `- ${i.file}${reasons(i.reasons)}`);
  section("Invariants", m.invariants, (i) => `- ${i.id}: ${i.statement}${i.knownGap ? ` [known gap: ${i.knownGap}]` : ""}${reasons(i.reasons)}${i.focus ? `\n    protected by ${i.protectedBy.join(", ")}` : ""}`);
  section("Decisions", m.adrs, (a) => `- ${a.file} [${a.status}]${a.notes.length ? ` ${a.notes.join("; ")}.` : ""}${reasons(a.reasons)}`);
  section("Past bugs", m.bugs, (b) => `- ${b.id} [${b.status}, ${b.review}] ${b.title}; guarded by ${b.regressionTests.join(", ") || "nothing yet"}${reasons(b.reasons)}`);
  section("Open risks", m.risks, (r) => `- ${r.id}: ${r.summary} (${r.evidence})`);
  section("Documents", m.docs, (d) => `- ${d.file}${reasons(d.reasons)}`);
  section("Procedures", m.procedures, (d) => `- ${d.file}${reasons(d.reasons)}`);
  out.push("", "Checks");
  for (const c of m.checks.tier) out.push(`- ${c}`);
  for (const c of m.checks.area) out.push(`- ${c.run}${reasons(c.reasons)}`);
  for (const c of m.checks.manual) out.push(`- manual ${c}`);
  out.push("", `Not loaded: ${m.notLoaded.areas} areas, ${m.notLoaded.adrs} ADRs, ${m.notLoaded.bugs} bug records, ${m.notLoaded.risks} risks; history (${m.notLoaded.history.join(", ")}) only when the task needs it.`);
  return out.join("\n");
}
