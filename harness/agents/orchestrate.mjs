#!/usr/bin/env node
// Agent orchestration helper for the coordinator (agentic A5, ADR-0062, docs/harness/ORCHESTRATION.md). Offline and
// read-only: it prints; it never writes files, starts agents or calls a network.
//
//   node harness/agents/orchestrate.mjs check                                   # profiles, skills, examples
//   node harness/agents/orchestrate.mjs route --paths <files...> [--text "<task>"] [--kind release]
//   node harness/agents/orchestrate.mjs packets --task <id> --objective "<text>" --paths <files...>
//   node harness/agents/orchestrate.mjs check-packet <packet.json>
//   node harness/agents/orchestrate.mjs check-return <return.json> --packet <packet.json>
//   node harness/agents/orchestrate.mjs check-pair -          # stdin: {"packet": {...}, "return": {...}}
//   node harness/agents/orchestrate.mjs check-scopes <packets.json>
//   node harness/agents/orchestrate.mjs next <history.json>
//   node harness/agents/orchestrate.mjs task-file <packet.json> --approved-at YYYY-MM-DD [--phase <label>] [--protected <glob>...]
//
// Exit codes: 0 done; 1 a check found problems; 2 usage.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { classify } from "../classify-change.mjs";
import { loadContext, retrieve } from "../context/retrieve.mjs";
import { packetProblems, returnProblems, taskFromPacket } from "./contract.mjs";
import { directoryProblems, loadRegistry, ROOT } from "./profiles.mjs";
import { route } from "./routing.mjs";
import { nextAction, scopeConflicts } from "./writers.mjs";

// "-" reads standard input, so a coordinator without an edit tool can check what a subagent returned.
const readJson = (root, f) => JSON.parse(f === "-" ? readFileSync(0, "utf8") : readFileSync(path.resolve(root, f), "utf8"));
const tracked = (root) => execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split(/\r?\n/).filter(Boolean);

export function parseArgs(argv) {
  const [cmd, ...rest] = argv;
  const opts = { cmd, args: [], paths: [], protected: [] };
  let into = "args";
  for (const a of rest) {
    if (a === "--paths") into = "paths";
    else if (a === "--protected") into = "protected";
    else if (["--text", "--kind", "--task", "--objective", "--packet", "--approved-at", "--phase"].includes(a)) into = a.slice(2);
    else if (a.startsWith("--")) throw new Error(`unknown option ${a}`);
    else if (["paths", "protected", "args"].includes(into)) opts[into].push(a);
    else { opts[into] = a; into = "args"; }
  }
  return opts;
}

export function contextFor(root) {
  const registry = loadRegistry(root);
  const register = readJson(root, "harness/invariants.json");
  return { registry, register, invariantIds: new Set(register.invariants.map((i) => i.id)), tiers: readJson(root, "harness/tiers.json"), files: tracked(root), root };
}

// Draft packets for every routed specialist except the coordinator. Read-only roles read all the task's paths. Writers
// split them: the documentation specialist gets the documents, the implementer everything else, and each writer has
// its own stage, so no two writers are active at once. The reviewer reviews the writer that was drafted last. The
// owner still approves before any writer starts.
const DOCS = (f) => f.startsWith("docs/") || (!f.includes("/") && f.endsWith(".md"));
export function draftPackets(ctx, { task, objective, paths, baselineCommit }) {
  const cls = classify(paths, ctx.tiers, ctx.register);
  const plan = route(cls, { text: objective });
  const manifest = retrieve(loadContext(ctx.root), { paths });
  const refs = [...manifest.instructions.map((i) => i.file), ...manifest.adrs.map((a) => a.file), ...manifest.bugs.map((b) => `bug ${b.id}`)].slice(0, 20);
  const roles = plan.specialists.map((s) => s.role);
  const scope = (role) => {
    if (role === "implementer") { const code = paths.filter((f) => !DOCS(f)); return roles.includes("documentation-specialist") ? code : paths; }
    if (role === "documentation-specialist") { const docs = paths.filter(DOCS); return docs.length ? docs : paths; }
    return paths;
  };
  const stageOf = (role) => plan.stages.find((s) => s.roles?.includes(role) && s.id !== "plan")?.id ?? "plan";
  const packetFor = (s, extra = {}) => {
    const role = ctx.registry.roles.find((r) => r.id === s.role);
    return {
      schemaVersion: 1, taskId: `${task}-${s.role}`, parentTaskId: task, role: s.role, stage: stageOf(s.role), objective, baselineCommit, tier: cls.tier,
      invariants: cls.invariants.map((i) => i.id), allowedPaths: scope(s.role), tools: role.tools,
      context: { manifest: `node harness/context/get-context.mjs --paths ${paths.join(" ")}`, refs }, resultFormat: "ccof-return-v1", ...extra,
    };
  };
  // The reviewer reviews each writer after it has written: the implementer at "review", the documents at "final-review".
  const out = [];
  for (const s of plan.specialists.filter((x) => x.role !== "coordinator")) {
    if (s.role !== "independent-reviewer") { out.push(packetFor(s)); continue; }
    if (roles.includes("implementer")) out.push(packetFor(s, { stage: "review", reviews: { taskId: `${task}-implementer`, role: "implementer" } }));
    if (roles.includes("documentation-specialist")) out.push(packetFor(s, { taskId: `${task}-independent-reviewer${roles.includes("implementer") ? "-docs" : ""}`, stage: "final-review", reviews: { taskId: `${task}-documentation-specialist`, role: "documentation-specialist" } }));
  }
  return out;
}
export function checkExamples(ctx) {
  const out = [];
  const dir = path.join(ctx.root, "harness", "agents", "examples");
  if (!existsSync(dir)) return out;
  for (const ex of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const packets = readJson(ctx.root, `harness/agents/examples/${ex}/packets.json`);
    for (const p of packets) out.push(...packetProblems(p, ctx).map((m) => `examples/${ex} ${p.taskId}: ${m}`));
    out.push(...scopeConflicts(packets, ctx.registry, ctx.files).map((m) => `examples/${ex}: ${m}`));
    const returnsFile = path.join(dir, ex, "returns.json");
    if (existsSync(returnsFile)) {
      for (const r of readJson(ctx.root, returnsFile)) {
        const p = packets.find((x) => x.taskId === r.taskId);
        if (!p) out.push(`examples/${ex}: return ${r.taskId} has no packet`);
        else out.push(...returnProblems(r, p, ctx).map((m) => `examples/${ex} ${r.taskId}: ${m}`));
      }
    }
  }
  return out;
}

export function run(argv, root = ROOT) {
  let o;
  try { o = parseArgs(argv); } catch (e) { return { code: 2, text: e.message }; }
  const ctx = contextFor(root);
  const report = (problems, ok) => (problems.length ? { code: 1, text: problems.map((p) => `- ${p}`).join("\n") } : { code: 0, text: ok });
  switch (o.cmd) {
    case "check": return report([...directoryProblems(root, ctx.registry), ...checkExamples(ctx)], "Agents, skills and examples: valid");
    case "route": {
      if (!o.paths.length) return { code: 2, text: "route needs --paths" };
      const plan = route(classify(o.paths, ctx.tiers, ctx.register), { text: o.text ?? "", kind: o.kind ?? "change" });
      return { code: 0, text: JSON.stringify(plan, null, 2) };
    }
    case "packets": {
      if (!o.task || !o.objective || !o.paths.length) return { code: 2, text: "packets needs --task, --objective and --paths" };
      const baselineCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
      return { code: 0, text: JSON.stringify(draftPackets(ctx, { task: o.task, objective: o.objective, paths: o.paths, baselineCommit }), null, 2) };
    }
    case "check-packet": return report(packetProblems(readJson(root, o.args[0]), ctx), "Packet: valid");
    case "check-return": {
      if (!o.packet) return { code: 2, text: "check-return needs --packet" };
      return report(returnProblems(readJson(root, o.args[0]), readJson(root, o.packet), ctx), "Return: valid");
    }
    case "check-pair": {
      const pair = readJson(root, o.args[0]);
      return report([...packetProblems(pair.packet, ctx), ...returnProblems(pair.return, pair.packet, ctx)], "Packet and return: valid");
    }
    case "check-scopes": {
      const packets = readJson(root, o.args[0]);
      const each = (Array.isArray(packets) ? packets : []).flatMap((p) => packetProblems(p, ctx).map((m) => `${p?.taskId}: ${m}`));
      return report([...(Array.isArray(packets) ? [] : ["packets: a JSON list"]), ...each, ...scopeConflicts(Array.isArray(packets) ? packets : [], ctx.registry, ctx.files)], "Scopes: one writer per workspace, no overlap");
    }
    case "next": return { code: 0, text: JSON.stringify(nextAction(readJson(root, o.args[0]), ctx.registry.limits), null, 2) };
    case "task-file": {
      try { return { code: 0, text: JSON.stringify(taskFromPacket(readJson(root, o.args[0]), { approvedBy: "owner", approvedAt: o["approved-at"], approvedProtectedPaths: o.protected, ...(o.phase ? { phase: o.phase } : {}) }, ctx), null, 2) }; } catch (e) { return { code: 1, text: e.message }; }
    }
    default: return { code: 2, text: "commands: check, route, packets, check-packet, check-return, check-pair, check-scopes, next, task-file" };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  const { code, text } = run(process.argv.slice(2));
  (code === 0 ? process.stdout : process.stderr).write(`${text}\n`);
  process.exitCode = code;
}
