// ADR register (agentic A4, ADR-0061). The ADR files are the source of truth: number, title and status are read from
// each file. harness/context/index.json adds only relations (partlySupersedes, supersedes, corrects) and the declared
// duplicate number. Pure functions, except readAdrs, which reads docs/adr/.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const RELATION_KINDS = ["supersedes", "partlySupersedes", "corrects"];
const ADR_FILE = /^(\d{4})-[a-z0-9-]+\.md$/;

// Status from the file's first "Status" line: "proposed" wins over "accepted" (a proposed decision that mentions an
// accepted one is still proposed); anything else is "undecided". "pending" anywhere on that line is kept as a flag.
export function parseStatus(text) {
  const line = text.split(/\r?\n/).slice(0, 15).find((l) => /\bstatus\b/i.test(l)) ?? "";
  const lower = line.toLowerCase();
  const status = /\bproposed\b/.test(lower) ? "proposed" : /\baccepted\b/.test(lower) ? "accepted" : "undecided";
  return { status, pending: /\bpending\b/.test(lower), statusLine: line.replace(/^[\s*#>-]+/, "").trim() };
}

export function parseAdr(fileName, text) {
  const m = ADR_FILE.exec(fileName);
  if (!m) return null;
  const title = (text.split(/\r?\n/).find((l) => l.startsWith("# ")) ?? "").replace(/^#\s*ADR[- ]?\d{4}:\s*/i, "").trim();
  return { stem: fileName.replace(/\.md$/, ""), number: m[1], file: `docs/adr/${fileName}`, title, ...parseStatus(text) };
}

export function readAdrs(root) {
  const dir = path.join(root, "docs", "adr");
  return readdirSync(dir).sort().map((f) => parseAdr(f, readFileSync(path.join(dir, f), "utf8"))).filter(Boolean);
}

// Effective state after relations: a target of "supersedes" is superseded; of "partlySupersedes" or "corrects" it
// stays in force but must be read with the newer ADR.
export function adrView(adrs, relations) {
  const byStem = new Map(adrs.map((a) => [a.stem, { ...a, supersededBy: [], partlySupersededBy: [], correctedBy: [] }]));
  for (const r of relations) {
    const target = byStem.get(r.to);
    if (!target) continue;
    if (r.kind === "supersedes") target.supersededBy.push(r.from);
    if (r.kind === "partlySupersedes") target.partlySupersededBy.push(r.from);
    if (r.kind === "corrects") target.correctedBy.push(r.from);
  }
  return byStem;
}

export function duplicateNumbers(adrs) {
  const seen = new Map();
  for (const a of adrs) seen.set(a.number, [...(seen.get(a.number) ?? []), a.stem]);
  return [...seen].filter(([, stems]) => stems.length > 1).map(([number, stems]) => ({ number, files: stems.sort() }));
}

// Problems with the ADR register and its relations. texts: stem -> file text (to check relation evidence and to catch
// a status line that names a relation nobody declared).
export function adrProblems(adrs, index, texts) {
  const out = [];
  const stems = new Set(adrs.map((a) => a.stem));
  const numbers = new Set(adrs.map((a) => a.number));
  const unpublished = new Set(index.unpublishedAdrNumbers?.numbers ?? []);
  const known = (n) => numbers.has(n) || unpublished.has(n);
  const declared = new Map((index.duplicateAdrNumbers ?? []).map((d) => [d.number, [...d.files].sort()]));
  for (const d of duplicateNumbers(adrs)) {
    const want = declared.get(d.number);
    if (!want) out.push(`ADR number ${d.number} is used by ${d.files.join(", ")} and is not declared in duplicateAdrNumbers`);
    else if (want.join() !== d.files.join()) out.push(`duplicate ADR ${d.number}: declared ${want.join(", ")}, found ${d.files.join(", ")}`);
  }
  for (const [number, files] of declared) {
    if (!duplicateNumbers(adrs).some((d) => d.number === number)) out.push(`duplicateAdrNumbers declares ${number}, but it is no longer duplicated: remove the declaration`);
    for (const f of files) if (!stems.has(f)) out.push(`duplicateAdrNumbers ${number}: no ADR ${f}`);
  }
  for (const a of adrs) if (!a.title) out.push(`${a.file}: no "# ADR-NNNN: title" line`);
  for (const r of index.adrRelations ?? []) {
    const name = `relation ${r.from} ${r.kind} ${r.to}`;
    if (!RELATION_KINDS.includes(r.kind)) out.push(`${name}: unknown kind`);
    if (!stems.has(r.from)) out.push(`${name}: no ADR ${r.from}`);
    if (!stems.has(r.to)) out.push(`${name}: no ADR ${r.to}`);
    if (r.from === r.to) out.push(`${name}: an ADR cannot relate to itself`);
    if (!r.evidence?.file || !r.evidence?.contains) out.push(`${name}: evidence {file, contains} is required`);
  }
  // A status line that says "supersede" or "corrects" needs a declared relation, so retrieval never misses it.
  for (const a of adrs) {
    const line = a.statusLine.toLowerCase();
    if (!/supersed|correct/.test(line)) continue;
    const has = (index.adrRelations ?? []).some((r) => r.from === a.stem || r.to === a.stem);
    if (!has) out.push(`${a.file}: its status line names a supersession or correction that adrRelations does not declare`);
  }
  for (const [stem, text] of Object.entries(texts ?? {})) {
    for (const n of citedAdrNumbers(text)) if (!known(n)) out.push(`docs/adr/${stem}.md cites ADR-${n}, which does not exist and is not declared unpublished`);
  }
  for (const n of unpublished) if (numbers.has(n)) out.push(`unpublishedAdrNumbers lists ${n}, but docs/adr has it now: remove it from the list`);
  return out;
}

export const citedAdrNumbers = (text) => [...new Set([...String(text).matchAll(/\bADR[- ]?(\d{4})\b/g)].map((m) => m[1]))].sort();
