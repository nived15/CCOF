#!/usr/bin/env node
// Focused context for a task (agentic A4, ADR-0061, docs/harness/CONTEXT.md). Prints which rules, decisions, past
// bugs, risks, documents and checks apply, and why; links them instead of copying them. Offline and read-only.
//
//   node harness/context/get-context.mjs --paths src/reconciler/reconcile-person.ts
//   node harness/context/get-context.mjs --invariant SEC-02 --json
//   node harness/context/get-context.mjs --checkpoint .env.agent/checkpoints/<taskId>.json
//   node harness/context/get-context.mjs --validate
//
// Exit codes: 0 done; 1 invalid input, checkpoint or context index; 2 usage.
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkpointProblems } from "./checkpoint.mjs";
import { formatManifest, loadContext, retrieve, ROOT } from "./retrieve.mjs";
import { areaAdrProblems, areaProblems, bugCitationProblems, indexProblems } from "./validate.mjs";

const USAGE = "usage: get-context.mjs (--paths <file|glob>... | --invariant <ID>... | --checkpoint <file> | --validate) [--json]";

export function parseArgs(argv) {
  const opts = { paths: [], invariants: [], checkpoint: null, validate: false, json: false };
  let list = null;
  for (const a of argv) {
    if (a === "--paths") list = opts.paths;
    else if (a === "--invariant" || a === "--invariants") list = opts.invariants;
    else if (a === "--json") opts.json = true;
    else if (a === "--validate") { opts.validate = true; list = null; }
    else if (a === "--checkpoint") list = "checkpoint";
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else if (list === "checkpoint") { opts.checkpoint = a; list = null; }
    else if (list) list.push(a);
    else throw new Error(`unexpected argument ${a}`);
  }
  if (!opts.validate && !opts.checkpoint && !opts.paths.length && !opts.invariants.length) throw new Error("give paths, invariants, a checkpoint or --validate");
  return opts;
}

export function contextContext(ctx) {
  return { invariantIds: new Set(ctx.register.invariants.map((i) => i.id)), adrs: ctx.adrById, files: ctx.files };
}

export function allProblems(ctx) {
  return [
    ...indexProblems(ctx),
    ...areaProblems(ctx.areas, ctx.files),
    ...areaAdrProblems(ctx.areas, ctx.adrs, ctx.index),
    ...bugCitationProblems(ctx.index.components, ctx.areas, ctx.bugs),
  ];
}

export function run(argv, root = ROOT) {
  let opts;
  try { opts = parseArgs(argv); } catch (e) { return { code: 2, text: `${e.message}\n${USAGE}` }; }
  const ctx = loadContext(root);
  if (opts.validate) {
    const problems = allProblems(ctx);
    return problems.length ? { code: 1, text: `Context index: ${problems.length} problem(s)\n${problems.map((p) => `- ${p}`).join("\n")}` } : { code: 0, text: "Context index: valid" };
  }
  let resume = null;
  if (opts.checkpoint) {
    let cp;
    try { cp = JSON.parse(readFileSync(path.resolve(root, opts.checkpoint), "utf8")); } catch (e) { return { code: 1, text: `checkpoint: cannot read JSON (${e.code ?? e.name})` }; }
    const problems = checkpointProblems(cp, contextContext(ctx));
    if (problems.length) return { code: 1, text: `Checkpoint invalid: ${problems.length} problem(s)\n${problems.map((p) => `- ${p}`).join("\n")}` };
    opts.paths.push(...cp.allowedPaths);
    opts.invariants.push(...cp.invariants);
    resume = cp;
  }
  let manifest;
  try { manifest = retrieve(ctx, { paths: opts.paths, invariants: opts.invariants }); } catch (e) { return { code: 1, text: e.message }; }
  if (opts.json) return { code: 0, text: JSON.stringify(resume ? { checkpoint: resume, manifest } : manifest, null, 2) };
  const head = resume ? resumeText(resume) : "";
  return { code: 0, text: head + formatManifest(manifest) };
}

export function resumeText(cp) {
  const lines = [`Resume ${cp.taskId}: ${cp.title}`, `Branch ${cp.branch} from ${cp.baselineCommit}; tier ${cp.tier}; updated ${cp.updatedAt}`];
  const part = (title, items) => { if (items.length) lines.push(`${title}:`, ...items.map((i) => `- ${i}`)); };
  part("Next actions", cp.nextActions);
  part("Open issues", cp.openIssues);
  part("Done", cp.completed);
  part("Acceptance", cp.acceptanceCriteria);
  part("Decisions", cp.decisions.map((d) => `${d.decision} (${d.approvedBy}${d.adr ? `, ${d.adr}` : ""}): ${d.reason}`));
  part("Evidence", cp.evidence.map((e) => `${e.date} ${e.command}: ${e.result}`));
  return `${lines.join("\n")}\n\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const { code, text } = run(process.argv.slice(2));
  (code === 0 ? process.stdout : process.stderr).write(`${text}\n`);
  process.exitCode = code;
}
