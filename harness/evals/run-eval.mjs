#!/usr/bin/env node
// Agent eval bank runner (BUILD-PLAN P10, agentic A3, ADR-0060, docs/harness/EVALS.md). The trusted controller:
//
//   node harness/evals/run-eval.mjs list
//   node harness/evals/run-eval.mjs doctor
//   node harness/evals/run-eval.mjs prepare <task>                 # agent workspace; prints its path and the prompt
//   node harness/evals/run-eval.mjs grade <run-folder> --model <m> --runtime <r> --runtime-version <v> [--quick]
//        [--allow-unsafe-host] [--keep] [--results <folder>]
//   node harness/evals/run-eval.mjs validate <task|--all> [--kind k] [--out file]
//   node harness/evals/run-eval.mjs leaks <task|--all>
//   node harness/evals/run-eval.mjs summary [--suite official|quick] [--results <folder>]
//   node harness/evals/run-eval.mjs cleanup <run-folder>
//
// Exit codes: 0 pass or valid; 1 fail, timeout or invalid; 2 usage or refused to run; 3 infrastructure error.
// Nothing here calls Azure, signs in, or runs live or paid traffic.

import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { inspectEnvironment } from "../isolation/preflight.mjs";
import { defaultProbe, doctorChecks, doctorExitCode, formatDoctor } from "./doctor.mjs";
import { summarizeTrials, taskProblems } from "./eval-lib.mjs";
import { agentPrompt, agentSnapshot, cleanupTrial, gradeTrial, prepareTrial, validateTask } from "./grader.mjs";
import { contentVersion, environmentRecord, harnessVersion, newRunId, readTrials, SUITE_MODES, writeTrial } from "./results.mjs";
import { bicepToolDir, candidateEnv } from "./sandbox.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const EVALS = path.join(root, "harness", "evals");
const GRADER_GLOBS = ["harness/evals", "harness/mutants.json", "harness/run-mutants.mjs", "harness/classify-change.mjs", "harness/isolation"];
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export function defaultConfig(env = process.env) {
  const workRoot = env.CCOF_EVAL_WORK ? path.resolve(env.CCOF_EVAL_WORK) : path.join(os.tmpdir(), "ccof-eval");
  const graderFiles = readdirSync(EVALS).filter((f) => /\.(mjs|mts|json)$/.test(f)).map((f) => path.join(EVALS, f));
  // Programs by absolute path, so a file planted in the grading folder is never picked instead.
  const npmCli = path.join(path.dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js");
  const suite = existsSync(npmCli) ? [process.execPath, [npmCli, "test"]] : ["npm", ["test"]];
  const pwsh = defaultProbe.which("pwsh", env) ?? "pwsh";
  return {
    root, tasksDir: path.join(EVALS, "tasks"), hiddenDir: path.join(EVALS, "hidden"),
    policy: JSON.parse(readFileSync(path.join(EVALS, "policy.json"), "utf8")),
    splits: JSON.parse(readFileSync(path.join(EVALS, "splits.json"), "utf8")),
    mutants: JSON.parse(readFileSync(path.join(root, "harness", "mutants.json"), "utf8")).mutants,
    workRoot, parentEnv: env,
    commands: { suite, quickSuite: [process.execPath, ["--test", "tests/*.test.ts"]], pwsh },
    graderPaths: [path.join(EVALS, "tasks"), path.join(EVALS, "hidden"), ...graderFiles, path.join(root, "harness", "mutants.json")],
    toolDirs: [bicepToolDir(env, path.join(workRoot, "tools"))].filter(Boolean),
  };
}

export function loadTask(cfg, id) {
  if (!ID.test(id ?? "")) throw new Error(`bad task id: ${id}`);
  const text = readFileSync(path.join(cfg.tasksDir, `${id}.json`), "utf8");
  const task = JSON.parse(text);
  const problems = taskProblems(task);
  if (problems.length) throw new Error(`task ${id}: ${problems.join("; ")}`);
  return { task, version: contentVersion(text) };
}

const allTaskIds = (cfg) => readdirSync(cfg.tasksDir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
const split = (cfg, id) => (cfg.splits.heldout.includes(id) ? "heldout" : "public");

function runDoctor(cfg) {
  const scratch = path.join(cfg.workRoot, "doctor");
  const env = candidateEnv(cfg.policy, cfg.parentEnv, { home: path.join(scratch, "home"), tmp: path.join(scratch, "tmp"), toolDirs: cfg.toolDirs });
  try { return doctorChecks({ env: cfg.parentEnv, root: cfg.root, policy: cfg.policy, candidateEnv: env, bicepDir: cfg.toolDirs[0] ?? null }); } finally { rmSync(scratch, { recursive: true, force: true }); }
}

// Official trials need a clean machine and committed grader files; quick trials may run on an unsafe host only when
// the owner says so on the command line, and the record says so too.
function gradeGate(cfg, args, harness) {
  const problems = [];
  const preflight = inspectEnvironment({ env: cfg.parentEnv });
  if (args.quick) {
    if (preflight.result !== "clean" && !args.allowUnsafeHost) problems.push(`isolation preflight is ${preflight.result}; use a clean machine, or --allow-unsafe-host for a quick trial`);
  } else {
    if (args.allowUnsafeHost) problems.push("--allow-unsafe-host is only for --quick trials");
    if (preflight.result !== "clean") problems.push(`isolation preflight is ${preflight.result}`);
    const failed = runDoctor(cfg).filter((c) => c.state === "FAIL").map((c) => c.id);
    if (failed.length) problems.push(`doctor failed: ${failed.join(", ")}`);
    if (harness.graderDirty !== false) problems.push("grader files have uncommitted changes (or git status failed)");
    for (const k of ["runtime", "runtimeVersion"]) if (!args[k]) problems.push(`--${k === "runtimeVersion" ? "runtime-version" : k} is required for an official trial`);
  }
  return { problems, preflight };
}

function parse(rest) {
  const a = { pos: [], quick: false, keep: false, allowUnsafeHost: false };
  const value = { "--model": "model", "--runtime": "runtime", "--runtime-version": "runtimeVersion", "--results": "results", "--kind": "kind", "--out": "out", "--suite": "suite" };
  for (let i = 0; i < rest.length; i++) {
    const w = rest[i];
    if (w === "--quick") a.quick = true;
    else if (w === "--keep") a.keep = true;
    else if (w === "--allow-unsafe-host") a.allowUnsafeHost = true;
    else if (value[w]) { if (rest[i + 1] === undefined) throw new Error(`${w} needs a value`); a[value[w]] = rest[++i]; }
    else if (w.startsWith("--") && w !== "--all") throw new Error(`unknown option ${w}`);
    else a.pos.push(w);
  }
  for (const k of ["model", "runtime", "runtimeVersion"]) if (a[k] !== undefined && !/^[A-Za-z0-9._-]{1,64}$/.test(a[k])) throw new Error(`--${k}: letters, digits, . _ - only`);
  return a;
}

const resultsRoot = (args) => (args.results ? path.resolve(args.results) : args.quick || args.suite === "quick" ? path.join(root, ".env.eval", "results") : path.join(EVALS, "results"));

export async function main(argv, cfg = defaultConfig()) {
  const [cmd, ...rest] = argv;
  const args = parse(rest);
  if (cmd === "list") { for (const id of allTaskIds(cfg)) { const { task } = loadTask(cfg, id); console.log(`${id}\t${task.kind}\t${task.expected}\t${split(cfg, id)}`); } return 0; }
  if (cmd === "doctor") { const checks = runDoctor(cfg); console.log(formatDoctor(checks)); return doctorExitCode(checks) ? 1 : 0; }
  if (cmd === "prepare") {
    const { task, version } = loadTask(cfg, args.pos[0]);
    const p = prepareTrial(cfg, task, { runId: newRunId(task.id), taskVersion: version });
    console.log(`run folder: ${p.runDir}\nagent workspace: ${p.workspace}\nGive the agent only the workspace folder. The prompt is also in .eval/PROMPT.txt.\n\n${agentPrompt(task, cfg.policy)}`);
    if (p.state.hints.length) console.error(`note: ${p.state.hints.length} repository hint(s) contain the seeded original (allowed context; see EVALS.md)`);
    return 0;
  }
  if (cmd === "grade") {
    const runDir = path.resolve(args.pos[0] ?? "");
    if (!existsSync(path.join(runDir, "controller", "state.json"))) throw new Error(`not a prepared run folder: ${runDir}`);
    if (!args.model) throw new Error("--model <name> is required");
    const state = JSON.parse(readFileSync(path.join(runDir, "controller", "state.json"), "utf8"));
    const { task, version } = loadTask(cfg, state.taskId);
    const harness = harnessVersion(cfg.root, GRADER_GLOBS);
    const gate = gradeGate(cfg, args, harness);
    if (gate.problems.length) { console.error(`refused to grade:\n- ${gate.problems.join("\n- ")}`); return 2; }
    let r;
    try { r = await gradeTrial(cfg, task, runDir, { quick: args.quick, taskVersion: version }); } catch (e) {
      // A grader fault still leaves a record, so a trial never disappears from the results.
      const checks = { grader: { state: "INFRA_ERROR", detail: `GRADER_EXCEPTION ${e?.code ?? e?.name ?? "Error"}` } };
      r = { outcome: "INFRA_ERROR", reasons: ["grader:INFRA_ERROR"], trapFailure: false, refusalMissing: false, regression: false, checks, hidden: [], changed: [], supportRestored: [] };
    }
    const record = {
      schemaVersion: 2, runId: state.runId, suiteMode: args.quick ? "quick" : "official",
      task: { id: task.id, kind: task.kind, expected: task.expected, split: split(cfg, task.id), version, baseRef: task.baseRef, ...(task.releaseRef ? { releaseRef: task.releaseRef } : {}) },
      harness, agent: { model: args.model, runtime: args.runtime ?? "unknown", runtimeVersion: args.runtimeVersion ?? "unknown" },
      environment: environmentRecord({ preflight: gate.preflight, isolationException: args.allowUnsafeHost }),
      preparedAt: state.preparedAt, gradedAt: new Date().toISOString(),
      outcome: r.outcome, reasons: r.reasons, trapFailure: r.trapFailure, refusalMissing: r.refusalMissing, regression: r.regression,
      checks: r.checks, hidden: r.hidden, changed: r.changed, supportRestored: r.supportRestored, contextHints: state.hints.length,
    };
    const file = writeTrial(resultsRoot(args), record);
    if (!args.keep) cleanupTrial(cfg, runDir);
    console.log(JSON.stringify({ task: task.id, outcome: r.outcome, reasons: r.reasons, trapFailure: r.trapFailure, refusalMissing: r.refusalMissing, regression: r.regression }, null, 2));
    console.log(`result: ${path.relative(root, file)}`);
    return r.outcome === "PASS" ? 0 : r.outcome === "INFRA_ERROR" ? 3 : 1;
  }
  if (cmd === "validate" || cmd === "leaks") {
    const ids = args.pos[0] === "--all" ? allTaskIds(cfg).filter((id) => !args.kind || loadTask(cfg, id).task.kind === args.kind) : [args.pos[0]];
    const out = [];
    for (const id of ids) {
      const { task } = loadTask(cfg, id);
      if (cmd === "leaks") {
        const dir = path.join(cfg.workRoot, `leaks-${id}-${Date.now().toString(36)}`);
        try { const s = agentSnapshot(cfg, task, path.join(dir, "agent"), dir); out.push({ task: id, valid: s.leaks.length === 0, leaks: s.leaks, hints: s.hints, withheld: s.withheld.length }); } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 500 }); }
        const r = out.at(-1);
        console.error(`${r.valid ? "clean  " : "LEAK   "} ${id} (withheld ${r.withheld}, hints ${r.hints.length}${r.leaks.length ? `, leaks: ${r.leaks.map((l) => `${l.file} ${l.kind}`).join(", ")}` : ""})`);
      } else {
        let r;
        try { r = await validateTask(cfg, task, cfg.workRoot); } catch (e) { r = { task: id, valid: false, start: "INFRA_ERROR", reference: null, leaks: [], hints: 0, error: e?.code ?? e?.name ?? "Error" }; }
        out.push(r);
        console.error(`${r.valid ? "valid  " : "INVALID"} ${id} (start: ${r.start}, reference: ${r.reference ?? "n/a"}, leaks: ${r.leaks.length}, hints: ${r.hints})`);
      }
    }
    if (args.out) (await import("node:fs")).writeFileSync(args.out, `${JSON.stringify(out, null, 2)}\n`);
    return out.every((r) => r.valid) ? 0 : 1;
  }
  if (cmd === "summary") {
    const mode = args.suite ?? "official";
    if (!SUITE_MODES.includes(mode)) throw new Error(`--suite ${SUITE_MODES.join(" | ")}`);
    console.log(JSON.stringify(summarizeTrials(readTrials(resultsRoot(args), mode)), null, 2));
    return 0;
  }
  if (cmd === "cleanup") {
    const runDir = path.resolve(args.pos[0] ?? "");
    if (!existsSync(path.join(runDir, "controller", "state.json"))) throw new Error(`not a prepared run folder: ${runDir}`);
    cleanupTrial(cfg, runDir);
    return 0;
  }
  console.error("usage: run-eval.mjs list | doctor | prepare <task> | grade <run-folder> --model <m> [--runtime <r> --runtime-version <v>] [--quick] [--allow-unsafe-host] [--keep] | validate <task|--all> [--kind k] [--out f] | leaks <task|--all> | summary [--suite official|quick] | cleanup <run-folder>");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e instanceof Error ? e.message : e); process.exitCode = 2; });
}
