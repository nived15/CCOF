// Agentic A5 (ADR-0062): custom agents and orchestration. Profiles match their approved roles and tool lists;
// read-only roles cannot write, run commands or delegate; writers start only by a person; routing picks specialists
// from the classifier; packets and returns are strict and attributable; one writer per workspace; retries are
// bounded; runtime differences are explicit. These are offline checks of definitions and harness logic: they do not
// prove that a Copilot runtime enforced anything (docs/harness/ORCHESTRATION.md section 8).
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, cpSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { classify } from "../harness/classify-change.mjs";
import {
  checkExamples, contextFor, directoryProblems, draftPackets, nextAction, normalizeTools, packetProblems, profileProblems,
  returnProblems, route, run, scopeConflicts, skillProblems, splitFrontMatter, stopConditions, taskFromPacket, unsupportedIn,
} from "../harness/agents/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const ctx = contextFor(root);
const reg = ctx.registry;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const tmp = mkdtempSync(path.join(os.tmpdir(), "ccof-agents-"));
after(() => rmSync(tmp, { recursive: true, force: true }));
const plan = (...files: string[]) => route(classify(files, ctx.tiers, ctx.register));
const roles = (p: ReturnType<typeof route>) => p.specialists.map((s) => s.role).sort();
const SHA = "e".repeat(40);
const packet = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1, taskId: "syn-001-security-reviewer", parentTaskId: "syn-001", role: "security-reviewer",
  objective: "Review the change for fail-closed behaviour.", baselineCommit: SHA, tier: "T3", invariants: ["SEC-01"],
  allowedPaths: ["src/resolver/decide.ts"], tools: ["read", "search"],
  context: { manifest: "node harness/context/get-context.mjs --paths src/resolver/decide.ts", refs: [".github/instructions/resolver.instructions.md"] },
  resultFormat: "ccof-return-v1", ...over,
});
const ret = (over: Record<string, unknown> = {}) => ({
  schemaVersion: 1, taskId: "syn-001-security-reviewer", role: "security-reviewer", outcome: "complete",
  findings: [{ id: "F1", severity: "note", claim: "Missing records are refused.", evidence: ["src/resolver/decide.ts:1"], invariant: "SEC-01" }],
  evidenceRefs: ["test: tests/resolver-decide.test.ts"], assumptions: [], requiredValidation: ["node --test tests/resolver-decide.test.ts"],
  recommendedAction: "No change needed.", blockers: [], ...over,
});

test("every agent profile and skill is valid, and every profile is an approved role", () => {
  assert.deepEqual(directoryProblems(root, reg), []);
  assert.equal(reg.roles.length, 8);
  for (const r of reg.roles) {
    const { fields } = splitFrontMatter(readFileSync(path.join(root, r.file), "utf8"));
    assert.equal(fields!.name, path.basename(r.file, ".agent.md"));
    assert.ok(String(fields!.description).length >= 20, r.id);
  }
});

test("tool permissions: read-only roles read and search only; only the coordinator delegates; writers start by a person", () => {
  const byId = Object.fromEntries(reg.roles.map((r) => [r.id, r]));
  for (const id of ["solution-architect", "security-reviewer", "finops-specialist", "test-designer", "independent-reviewer"]) {
    assert.deepEqual(byId[id].tools, ["read", "search"], id);
    assert.equal(byId[id].writes, false, id);
  }
  assert.deepEqual(reg.roles.filter((r) => r.tools.includes("agent")).map((r) => r.id), ["coordinator"]);
  assert.ok(!byId.coordinator.tools.includes("edit"), "the coordinator never edits");
  assert.deepEqual(reg.roles.filter((r) => r.tools.includes("edit")).map((r) => r.id).sort(), ["documentation-specialist", "implementer"]);
  assert.ok(!byId["documentation-specialist"].tools.includes("execute"));
  for (const r of reg.roles) assert.ok(!r.tools.includes("web") && !r.tools.some((t) => t.includes("/")), `${r.id}: no web or MCP tools`);
  for (const r of reg.roles.filter((x) => x.writes)) {
    assert.equal(r.start, "human");
    assert.equal(splitFrontMatter(readFileSync(path.join(root, r.file), "utf8")).fields!["disable-model-invocation"], true, r.id);
  }
  assert.deepEqual(normalizeTools(["Bash", "Grep", "Read", "Task"], reg.toolAliases).tools, ["agent", "execute", "read", "search"]);
  assert.equal(normalizeTools(undefined, reg.toolAliases).all, true);
  assert.equal(normalizeTools(["*"], reg.toolAliases).all, true);
  assert.deepEqual(normalizeTools(["reed", "github/*"], reg.toolAliases), { all: false, tools: [], unknown: ["reed"], namespaced: ["github/*"] });
});

test("a profile that widens or misnames its tools, or drops its rules, is refused", () => {
  const rel = ".github/agents/ccof-independent-reviewer.agent.md";
  const good = readFileSync(path.join(root, rel), "utf8");
  const swap = (from: RegExp, to: string) => profileProblems(rel, good.replace(from, to), reg, root).join("\n");
  assert.match(swap(/^tools:.*$/m, "tools: [read, search, edit]"), /differ from the approved[\s\S]*read-only role has "edit"/);
  assert.match(swap(/^tools:.*$/m, "tools: [read, search, execute]"), /read-only role has "execute"/);
  assert.match(swap(/^tools:.*$/m, "tools: [read, search, agent]"), /only the coordinator may delegate/);
  assert.match(swap(/^tools:.*\r?\n/m, ""), /tools must be an explicit list/);
  assert.match(swap(/^tools:.*$/m, "tools: ['*']"), /tools must be an explicit list/);
  assert.match(swap(/^tools:.*$/m, "tools: [read, serach]"), /unknown tool "serach"/);
  assert.match(swap(/^tools:.*$/m, "tools: [read, search, github/*]"), /MCP or extension tool/);
  assert.match(swap(/^name:.*$/m, "name: reviewer"), /name must be "ccof-independent-reviewer"/);
  assert.match(swap(/^---\r?\n/, "---\nhandoffs: [{label: Go, agent: x, prompt: y}]\n"), /field "handoffs" is not portable/);
  assert.match(swap(/\.github\/copilot-instructions\.md/g, "the rules"), /body must name \.github\/copilot-instructions\.md/);
  const writer = ".github/agents/ccof-implementer.agent.md";
  assert.match(profileProblems(writer, readFileSync(path.join(root, writer), "utf8").replace(/^disable-model-invocation:.*\r?\n/m, ""), reg, root).join(), /writer must set disable-model-invocation: true/);
});

test("unknown roles are refused in the agents folder and in packets", () => {
  const fake = path.join(tmp, "repo");
  cpSync(path.join(root, ".github", "agents"), path.join(fake, ".github", "agents"), { recursive: true });
  mkdirSync(path.join(fake, "docs", "harness"), { recursive: true });
  writeFileSync(path.join(fake, ".github", "agents", "helper.agent.md"), "---\nname: helper\ndescription: A helper that nobody approved.\ntools: [read]\n---\nHi\n");
  assert.ok(directoryProblems(fake, reg).some((p) => p.includes(".github/agents/helper.agent.md: unknown role")));
  assert.deepEqual(profileProblems(".github/agents/helper.agent.md", "x", reg, root), [".github/agents/helper.agent.md: unknown role (not in harness/agents/roles.json)"]);
  assert.match(packetProblems(packet({ role: "deployer" }), ctx).join(), /unknown role "deployer"/);
});

test("risk-based routing picks only the specialists a change needs", () => {
  assert.deepEqual(roles(plan("docs/operate/troubleshooting.md")), ["coordinator", "documentation-specialist", "independent-reviewer"]);
  assert.deepEqual(roles(plan("admin/ui-v3/pages/groups.tsx")), ["coordinator", "implementer", "independent-reviewer", "test-designer"]);
  const money = plan("src/reconciler/reconcile-person.ts");
  assert.ok(roles(money).includes("finops-specialist") && roles(money).includes("solution-architect"));
  assert.ok(!roles(money).includes("security-reviewer"), "no SEC invariant or identity path");
  const gateway = plan("infra/gateway/policy/claude-messages.template.xml");
  for (const r of ["security-reviewer", "solution-architect", "finops-specialist"]) assert.ok(roles(gateway).includes(r), r);
  assert.ok(gateway.specialists.find((s) => s.role === "finops-specialist")!.reasons.includes("touches DATA-02"));
  const auth = plan("src/resolver/http-handler.ts");
  assert.ok(auth.specialists.find((s) => s.role === "security-reviewer")!.reasons.some((r) => r.startsWith("touches SEC-0")));
  assert.deepEqual(plan("docs/operate/troubleshooting.md").skipped.sort(), ["finops-specialist", "implementer", "security-reviewer", "solution-architect", "test-designer"]);
  const stages = gateway.stages.map((s) => s.id);
  assert.deepEqual(stages, ["plan", "define-tests", "approve-packet", "implement", "evaluate", "review", "approve-merge"]);
  assert.deepEqual(gateway.stages[0].parallel!.sort(), ["finops-specialist", "security-reviewer", "solution-architect"]);
  assert.ok(gateway.stages.find((s) => s.id === "approve-packet")!.human);
});

test("human stop conditions: dependencies, contracts, protected policy, production operations and releases", () => {
  const ids = (s: ReturnType<typeof stopConditions>) => s.map((x) => x.id);
  assert.ok(ids(stopConditions({ files: ["package.json"] })).includes("dependency"));
  assert.ok(ids(stopConditions({ files: [".github/workflows/harness.yml"] })).includes("workflow-or-charter"));
  assert.ok(ids(stopConditions({ files: ["harness/hooks/policy.json"] })).includes("protected-policy"));
  assert.ok(ids(stopConditions({ files: ["src/contracts/model-families.ts"] })).includes("contract"));
  assert.ok(ids(stopConditions({ invariants: ["DATA-03"] })).includes("contract"));
  for (const t of ["run Stage 5 -Apply", "Deploy-GatewayRevision.ps1 -MakeCurrent", "az group delete -n x", "az rest --method post --uri x", "CCOF_LIVE_TESTS=1 npm test", "git push origin main"]) assert.ok(ids(stopConditions({ text: t })).includes("production-operation"), t);
  assert.ok(ids(stopConditions({ kind: "release" })).includes("release"));
  assert.deepEqual(stopConditions({ files: ["admin/ui-v3/pages/groups.tsx"], text: "Fix a label." }), []);
});

test("delegation packets: valid packets pass; unknown keys, pasted context, wrong tools and self-review are refused", () => {
  assert.deepEqual(packetProblems(packet(), ctx), []);
  const bad = (over: Record<string, unknown>) => packetProblems(packet(over), ctx).join("\n");
  assert.match(bad({ transcript: "user: ..." }), /packet\.transcript: unknown key/);
  assert.match(bad({ tools: ["read", "search", "edit"] }), /may not have "edit"[\s\S]*is read-only/);
  assert.match(bad({ tools: ["read", "execute"] }), /may not have "execute"/);
  assert.match(bad({ context: { refs: ["x"], text: "whole file pasted here" } }), /unknown key \(link context/);
  assert.match(bad({ context: { refs: [] } }), /at least one reference/);
  assert.match(bad({ baselineCommit: "abc" }), /40-character SHA/);
  assert.match(bad({ invariants: ["SEC-99"] }), /SEC-99 is not in harness\/invariants\.json/);
  assert.match(bad({ allowedPaths: ["../outside/**"] }), /not a repository glob/);
  assert.match(bad({ allowedPaths: ["nowhere/at/all.ts"] }), /matches nothing/);
  assert.match(bad({ resultFormat: "free text" }), /ccof-return-v1/);
  const reviewer = { role: "independent-reviewer", taskId: "syn-001-independent-reviewer" };
  assert.match(bad({ ...reviewer, reviews: { taskId: "syn-001-independent-reviewer", role: "implementer" } }), /never reviews its own task/);
  assert.match(bad({ ...reviewer, reviews: { taskId: "syn-001-x", role: "independent-reviewer" } }), /never reviews its own task/);
  assert.match(bad({ reviews: { taskId: "syn-001-implementer", role: "implementer" } }), /only the independent reviewer reviews/);
  assert.equal(packetProblems(packet({ ...reviewer, reviews: { taskId: "syn-001-implementer", role: "implementer" } }), ctx).length, 0);
});

test("returns are bounded, attributable and evidence-backed", () => {
  const p = packet();
  assert.deepEqual(returnProblems(ret(), p, ctx), []);
  const bad = (over: Record<string, unknown>, pk: Record<string, unknown> = p) => returnProblems(ret(over), pk, ctx).join("\n");
  assert.match(bad({ conversation: ["..."] }), /return\.conversation: unknown key/);
  assert.match(bad({ taskId: "syn-001-other" }), /taskId: must match the packet \(attribution\)/);
  assert.match(bad({ role: "solution-architect" }), /role: must match the packet/);
  assert.match(bad({ outcome: "great" }), /outcome: one of/);
  assert.match(bad({ findings: [{ id: "F1", severity: "note", claim: "x", evidence: [] }] }), /evidence: at least one reference/);
  assert.match(bad({ findings: [{ id: "F1", severity: "note", claim: "x", evidence: ["src/resolver/decide.ts:99999"] }] }), /has no line 99999/);
  assert.match(bad({ findings: [{ id: "F1", severity: "note", claim: "x", evidence: ["trust me"] }] }), /is not path:line/);
  assert.match(bad({ findings: Array.from({ length: 21 }, (_, i) => ({ id: `F${i}`, severity: "note", claim: "x", evidence: ["src/resolver/decide.ts:1"] })) }), /at most 20/);
  assert.match(bad({ findings: [{ id: "F1", severity: "note", claim: "x".repeat(601), evidence: ["src/resolver/decide.ts:1"] }] }), /text of 1 to 600/);
  assert.match(bad({ outcome: "blocked", blockers: [] }), /blocked outcome names its blockers/);
  assert.match(bad({ changedFiles: ["src/resolver/decide.ts"] }), /read-only and changes nothing/);
  const writer = packet({ taskId: "syn-001-implementer", role: "implementer", tools: ["read", "search", "edit", "execute"] });
  assert.match(bad({ taskId: "syn-001-implementer", role: "implementer", changedFiles: ["src/resolver/http-handler.ts"] }, writer), /outside the packet's allowedPaths/);
});

test("independent reviewer: read-only profile, verdict-first answer, and never its own work", () => {
  const profile = splitFrontMatter(readFileSync(path.join(root, ".github/agents/ccof-independent-reviewer.agent.md"), "utf8"));
  assert.deepEqual(normalizeTools(profile.fields!.tools, reg.toolAliases).tools, ["read", "search"]);
  assert.match(profile.body, /Do not change files/);
  const p = packet({ taskId: "syn-001-independent-reviewer", role: "independent-reviewer", reviews: { taskId: "syn-001-implementer", role: "implementer" } });
  const r = (action: string) => returnProblems(ret({ taskId: "syn-001-independent-reviewer", role: "independent-reviewer", recommendedAction: action }), p, ctx).join();
  assert.equal(r("changes-needed: add the boundary test."), "");
  assert.match(r("Looks fine to me."), /a review starts with approve, changes-needed, stop-and-ask/);
});

test("single writer: one writer per workspace; overlapping writer scopes conflict; isolated workspaces need an integrator", () => {
  const w = (taskId: string, allowedPaths: string[], extra: Record<string, unknown> = {}) => packet({ taskId, role: "implementer", tools: ["read", "search", "edit", "execute"], allowedPaths, ...extra });
  const reader = packet();
  assert.deepEqual(scopeConflicts([w("a-impl", ["src/resolver/**"]), reader, packet({ taskId: "a-arch", role: "solution-architect" })], reg, ctx.files), []);
  assert.match(scopeConflicts([w("a-impl", ["src/resolver/**"]), w("b-impl", ["docs/**"])], reg, ctx.files).join(), /writers at the same time/);
  // The implementer and the documentation specialist work in different stages (implement, then document): disjoint
  // scopes are fine, overlapping scopes are not.
  const docs = packet({ taskId: "b-docs", role: "documentation-specialist", tools: ["read", "search", "edit"], allowedPaths: ["docs/**"] });
  assert.deepEqual(scopeConflicts([w("a-impl", ["src/resolver/**"]), docs], reg, ctx.files), []);
  assert.match(scopeConflicts([w("a-impl", ["src/resolver/**", "docs/SYNC.md"]), docs], reg, ctx.files).join(), /may write the same files/);
  const isoA = { workspace: "isolated:wt-a", integrationOwner: "coordinator" };
  const isoB = { workspace: "isolated:wt-b", integrationOwner: "coordinator" };
  assert.deepEqual(scopeConflicts([w("a-impl", ["src/resolver/**"], isoA), w("b-impl", ["src/sync/**"], isoB)], reg, ctx.files), []);
  assert.match(scopeConflicts([w("a-impl", ["src/resolver/**"], isoA), w("b-impl", ["src/resolver/decide.ts"], isoB)], reg, ctx.files).join(), /may write the same files/);
  assert.match(scopeConflicts([w("a-impl", ["src/**"], isoA), w("b-impl", ["src/new-folder/x.ts"], isoB)], reg, ctx.files).join(), /may write the same files/);
  assert.match(scopeConflicts([w("a-impl", ["src/resolver/**"], { workspace: "isolated:wt-a" }), w("b-impl", ["src/sync/**"], isoB)], reg, ctx.files).join(), /needs an integration owner/);
  assert.match(packetProblems(w("c-impl", ["src/sync/**"], { workspace: "isolated:wt-c" }), ctx).join(), /integrationOwner/);
});

test("evaluator-optimiser loop: deterministic feedback, bounded retries, escalation on no progress or infrastructure", () => {
  const L = reg.limits;
  const h = (...attempts: [string, string, string?][][]) => attempts.map((checks, i) => ({ attempt: i + 1, checks: checks.map(([id, state, signature]) => ({ id, state, signature })) }));
  assert.equal(nextAction([], L).action, "retry");
  assert.equal(nextAction(h([["unit", "PASS"]]), L).action, "done");
  const one = nextAction(h([["unit", "FAIL", "expected 0, got 1"]]), L);
  assert.equal(one.action, "retry");
  assert.deepEqual(one.feedback, ["unit: FAIL (expected 0, got 1)"]);
  assert.equal(nextAction(h([["unit", "FAIL", "a"]], [["unit", "FAIL", "a"]]), L).action, "escalate", "same failure twice");
  assert.equal(nextAction(h([["unit", "FAIL", "a"]], [["unit", "FAIL", "b"]]), L).action, "retry", "progress: a different failure");
  const three = nextAction(h([["unit", "FAIL", "a"]], [["unit", "FAIL", "b"]], [["unit", "FAIL", "c"]]), L);
  assert.equal(three.action, "escalate");
  assert.match(three.reason, /attempt limit 3/);
  assert.equal(nextAction(h([["npm-test", "TIMEOUT"]]), L).action, "escalate");
  assert.equal(nextAction(h([["npm-test", "INFRA_ERROR"]]), L).action, "escalate");
  assert.equal(nextAction(h([["tiers", "STOP", "protected policy"]]), L).action, "stop");
});

test("unsupported runtime capabilities are explicit, and the CCOF profiles use none of them", () => {
  for (const r of reg.roles) {
    const { fields } = splitFrontMatter(readFileSync(path.join(root, r.file), "utf8"));
    for (const rt of ["copilot-cli", "vscode-copilot", "cloud-agent"]) assert.deepEqual(unsupportedIn(fields!, reg, rt), [], `${r.id} in ${rt}`);
  }
  const local = { name: "x", description: "y", tools: ["read", "agent"], agents: ["ccof-security-reviewer"], handoffs: [{ label: "Go", agent: "x", prompt: "y" }] };
  assert.deepEqual(unsupportedIn(local, reg, "copilot-cli").sort(), ["agents allow-list", "field agents", "field handoffs", "handoffs"]);
  assert.ok(unsupportedIn({ name: "x", description: "y", tools: ["web", "todo"] }, reg, "cloud-agent").includes("tool web"));
  assert.ok(unsupportedIn({ name: "x", description: "y", tools: ["web", "todo"] }, reg, "cloud-agent").includes("tool todo"));
  assert.equal(reg.runtimes["vscode-local"].deprecated, "2027-02");
  assert.deepEqual(unsupportedIn({}, reg, "jetbrains"), ["unknown runtime jetbrains"]);
});

test("skills: valid front matter, their folder name, and only real paths", () => {
  const rel = ".github/skills/ccof-release-assessment/SKILL.md";
  const good = readFileSync(path.join(root, rel), "utf8");
  assert.deepEqual(skillProblems(rel, good, reg, root), []);
  assert.match(skillProblems(rel, good.replace(/^name:.*$/m, "name: release"), reg, root).join(), /name must equal its folder/);
  assert.match(skillProblems(rel, good.replace(/^---\r?\n/, "---\nallowed-tools: [shell]\n"), reg, root).join(), /field "allowed-tools" is not used/);
  assert.match(skillProblems(rel, `${good}\nRun tests/Test-Nothing.ps1.\n`, reg, root).join(), /names tests\/Test-Nothing\.ps1, which does not exist/);
});

test("an approved writer packet becomes the A2 task file only with the owner's dated approval", () => {
  const w = packet({ taskId: "syn-001-implementer", role: "implementer", tools: ["read", "search", "edit", "execute"] });
  assert.throws(() => taskFromPacket(w, undefined), /only the owner's dated approval/);
  assert.throws(() => taskFromPacket(w, { approvedBy: "coordinator", approvedAt: "2026-12-05" }), /only the owner/);
  const task = taskFromPacket(w, { approvedBy: "owner", approvedAt: "2026-12-05" });
  assert.deepEqual(task.writePaths, ["src/resolver/decide.ts"]);
  assert.equal(task.network, "none");
  assert.deepEqual(task.approvedProtectedPaths, []);
  assert.equal(run(["task-file", "harness/agents/examples/syn-001/packets.json"], root).code, 1, "no date, no task file");
});

test("worked examples: the synthetic task and the LIVE-03 investigation validate end to end", () => {
  assert.deepEqual(checkExamples(ctx), []);
  const syn = JSON.parse(readFileSync(path.join(root, "harness/agents/examples/syn-001/packets.json"), "utf8"));
  assert.deepEqual(syn.filter((p: any) => reg.roles.find((r) => r.id === p.role)!.writes).length, 1, "one writer");
  // The review loop that really ran (docs/harness/ORCHESTRATION.md section 9): blocked, then contract drift, then valid.
  const history = JSON.parse(readFileSync(path.join(root, "harness/agents/examples/syn-001/history.json"), "utf8"));
  assert.deepEqual(history.map((_: unknown, i: number) => nextAction(history.slice(0, i + 1), reg.limits).action), ["retry", "retry", "done"]);
  const reviewer = syn.find((p: any) => p.role === "independent-reviewer");
  const attempts = JSON.parse(readFileSync(path.join(root, "harness/agents/examples/syn-001/review-attempts.json"), "utf8"));
  // The reviewer cited lines of the test it reviewed in the throwaway clone; that test is not in this repository.
  const real = (r: unknown) => returnProblems(r, reviewer, ctx).filter((p) => !/tests\/cost-rate-card\.test\.ts has no line/.test(p));
  assert.equal(attempts[0].return.outcome, "blocked");
  assert.deepEqual(real(attempts[0].return), []);
  assert.ok(real(attempts[1].return).length > 0 && real(attempts[1].return).every((p) => /severity: blocker, concern, note/.test(p)), "attempt 2 failed only on severity");
  assert.deepEqual(real(attempts[2].return), []);
  assert.match(attempts[2].return.recommendedAction, /^approve/);
  const live = JSON.parse(readFileSync(path.join(root, "harness/agents/examples/live-03/packets.json"), "utf8"));
  assert.ok(live.every((p: any) => !reg.roles.find((r) => r.id === p.role)!.writes), "LIVE-03 is investigation only");
  assert.ok(live.every((p: any) => p.invariants.includes("DEP-06")));
  // The real LIVE-03 returns are attributable, and the contract refuses them for exactly what drifted.
  const raw = JSON.parse(readFileSync(path.join(root, "harness/agents/examples/live-03/raw-returns.json"), "utf8"));
  const byRole = (role: string) => returnProblems(raw.find((r: any) => r.role === role), live.find((p: any) => p.role === role), ctx);
  const arch = byRole("solution-architect");
  const sec = byRole("security-reviewer");
  assert.ok(arch.some((p) => /is not path:line/.test(p)) && arch.some((p) => /Deploy-GatewayRevision\.ps1 has no line 63/.test(p)), arch.join("\n"));
  assert.ok(arch.every((p) => /evidenceRefs: (.* is not path:line|infra\/gateway\/Deploy-GatewayRevision\.ps1 has no line 63)/.test(p)), arch.join("\n"));
  assert.ok(sec.length > 0 && sec.every((p) => /severity: blocker, concern, note/.test(p)), sec.join("\n"));
});

test("draft packets come from routing and carry focused context, not documents", () => {
  const packets = draftPackets(ctx, { task: "syn-002", objective: "Explain the reply version check.", paths: ["infra/gateway/policy/claude-messages.template.xml"], baselineCommit: SHA });
  assert.deepEqual(packets.map((p) => p.role).sort(), ["finops-specialist", "implementer", "independent-reviewer", "security-reviewer", "solution-architect", "test-designer"]);
  for (const p of packets) assert.deepEqual(packetProblems(p, ctx), [], p.taskId);
  assert.ok(packets[0].context.refs.includes(".github/instructions/gateway.instructions.md"));
  assert.ok(packets[0].context.refs.length <= 20);
  assert.equal(run(["check"], root).code, 0);
  assert.equal(run(["bogus"], root).code, 2);
});

// ---- Independent review, round 1 (ADR-0062): each case failed before its fix ----
test("review: front matter cannot hide fields in __proto__, and an unclosed flow list fails fast", () => {
  const rel = ".github/agents/ccof-security-reviewer.agent.md";
  const good = readFileSync(path.join(root, rel), "utf8");
  assert.match(profileProblems(rel, good.replace(/^tools:.*$/m, "__proto__: { tools: [read, search] }"), reg, root).join(), /no valid front matter|tools must be an explicit list|__proto__/);
  const impl = ".github/agents/ccof-implementer.agent.md";
  assert.match(profileProblems(impl, readFileSync(path.join(root, impl), "utf8").replace(/^disable-model-invocation:.*$/m, "__proto__:\n  disable-model-invocation: true"), reg, root).join(), /no valid front matter|disable-model-invocation|__proto__/);
  const started = Date.now();
  assert.equal(splitFrontMatter("---\nname: x\ndescription: multi line flow list\ntools: [read,\n  search]\n---\nbody").fields, null);
  assert.ok(Date.now() - started < 2000, "fails fast");
});

test("review: list fields must be lists, writers must list changed files, and tools must be a list", () => {
  const p = packet();
  const long = "x".repeat(55000);
  for (const k of ["findings", "evidenceRefs", "assumptions", "requiredValidation", "blockers"]) {
    assert.match(returnProblems(ret({ [k]: long }), p, ctx).join(), new RegExp(`return\\.${k}: a list`), k);
  }
  const writer = packet({ taskId: "syn-001-implementer", role: "implementer", tools: ["read", "search", "edit", "execute"] });
  const wret = (over: Record<string, unknown>) => returnProblems(ret({ taskId: "syn-001-implementer", role: "implementer", ...over }), writer, ctx).join();
  assert.match(wret({ changedFiles: "infra/gateway/render.ts" }), /changedFiles: a list/);
  assert.match(wret({}), /changedFiles: required for a writer/);
  assert.match(packetProblems(packet({ role: "solution-architect", taskId: "syn-001-solution-architect", tools: "edit, execute, agent" }), ctx).join(), /packet\.tools: a list/);
  assert.match(packetProblems(packet({ invariants: "SEC-01" }), ctx).join(), /packet\.invariants: a list/);
});

test("review: evidence stays inside tracked files and line ranges are checked", () => {
  const p = packet();
  const ev = (e: string) => returnProblems(ret({ evidenceRefs: [e] }), p, ctx).join();
  assert.match(ev("../../../../../../Windows/win.ini:1"), /not path:line|outside the repository/);
  assert.match(ev("docs:1"), /not a tracked file/);
  assert.match(ev(".env.agent/task.json:1"), /not a tracked file/);
  assert.match(ev("package.json:5-2"), /range/);
  assert.match(ev("package.json:1-999999"), /has no line 999999/);
  assert.equal(ev("package.json:1-2"), "");
});

test("review: task files are valid for the A2 hooks, from writer packets only", async () => {
  const { validateTask } = await import("../harness/hooks/index.mjs");
  const w = packet({ taskId: "rate-card-boundary-test-implementer", parentTaskId: "rate-card-boundary-test", role: "implementer", tools: ["read", "search", "edit", "execute"] });
  const task = taskFromPacket(w, { approvedBy: "owner", approvedAt: "2026-12-05" });
  assert.deepEqual(validateTask(task).problems ?? [], []);
  assert.throws(() => taskFromPacket(packet({ role: "solution-architect", taskId: "x-solution-architect" }), { approvedBy: "owner", approvedAt: "2026-12-05" }), /writer packet/);
  assert.throws(() => taskFromPacket({ ...w, allowedPaths: ["../outside/**"] }, { approvedBy: "owner", approvedAt: "2026-12-05" }), /packet has problems/);
});

test("review: drafted packets never put two writers in one stage, and the reviewer reviews the real writer", () => {
  const mixed = draftPackets(ctx, { task: "tst-1", objective: "Change a cost rule and its chargeback page.", paths: ["src/cost/rate-card.ts", "docs/CHARGEBACK.md"], baselineCommit: SHA });
  assert.deepEqual(scopeConflicts(mixed, reg, ctx.files), []);
  const impl = mixed.find((p) => p.role === "implementer")!;
  const docs = mixed.find((p) => p.role === "documentation-specialist")!;
  assert.deepEqual(impl.allowedPaths, ["src/cost/rate-card.ts"]);
  assert.deepEqual(docs.allowedPaths, ["docs/CHARGEBACK.md"]);
  assert.notEqual(impl.stage, docs.stage);
  const docsOnly = draftPackets(ctx, { task: "tst-2", objective: "Fix a page.", paths: ["docs/GATEWAY.md"], baselineCommit: SHA });
  assert.deepEqual(docsOnly.find((p) => p.role === "independent-reviewer")!.reviews, { taskId: "tst-2-documentation-specialist", role: "documentation-specialist" });
  const same = [impl, { ...docs, stage: impl.stage, allowedPaths: ["src/cost/rate-card.ts"] }];
  assert.match(scopeConflicts(same, reg, ctx.files).join(), /may write the same files/);
});

test("review: production-operation stops catch the repository's own command forms", () => {
  for (const t of ["$env:CCOF_LIVE_TESTS = '1'; npm test", "./Stage.ps1 -apply", "Deploy -makecurrent", "az functionapp deployment source config-zip -g x", "az storage blob upload -f x", "az apim api import --path x", "az webapp restart -n x", "git -C repo push", "az functionapp config access-restriction add -g x"]) {
    assert.ok(stopConditions({ text: t }).some((s) => s.id === "production-operation"), t);
  }
  for (const t of ["az account show", "az bicep build --file x.bicep --stdout", "git status", "Read the Apply section"]) assert.deepEqual(stopConditions({ text: t }), [], t);
});

test("review: the protected-policy stop covers every hook-protected path, and an empty check run is not done", () => {
  const policy = JSON.parse(readFileSync(path.join(root, "harness/hooks/policy.json"), "utf8"));
  for (const f of ["tests/fixtures/customer/seal.json", ".gitignore", ".claude/settings.json", ".github/copilot/settings.json"]) {
    assert.ok(stopConditions({ files: [f] }).some((s) => s.id === "protected-policy"), f);
  }
  assert.ok(policy.protectedPaths.length > 10);
  assert.equal(nextAction([{ attempt: 1, checks: [] }], reg.limits).action, "escalate");
});
// ---- Independent review, round 2 ----
test("review 2: a stage is tied to its role, so a label cannot make two writers sequential", () => {
  const a = packet({ taskId: "w-a-implementer", role: "implementer", tools: ["read", "search", "edit", "execute"], allowedPaths: ["src/cost/rate-card.ts"], stage: "implement" });
  const b = { ...a, taskId: "w-b-implementer", stage: "evaluate" };
  assert.match(packetProblems(b, ctx).join(), /packet\.stage: implementer runs only in implement/);
  assert.match(scopeConflicts([a, b], reg, ctx.files).join(), /writers at the same time/);
  assert.match(packetProblems(packet({ stage: "implement" }), ctx).join(), /security-reviewer runs only in plan, review/);
});

test("review 2: the code change gets the review, and the docs change gets its own final review", () => {
  const mixed = draftPackets(ctx, { task: "tst-1", objective: "Change a cost rule and its chargeback page.", paths: ["src/cost/rate-card.ts", "docs/CHARGEBACK.md"], baselineCommit: SHA });
  const reviews = mixed.filter((p) => p.role === "independent-reviewer").map((p) => `${p.stage}:${p.reviews.role}`).sort();
  assert.deepEqual(reviews, ["final-review:documentation-specialist", "review:implementer"]);
  for (const p of mixed) assert.deepEqual(packetProblems(p, ctx), [], p.taskId);
  assert.deepEqual(route(classify(["src/cost/rate-card.ts", "docs/CHARGEBACK.md"], ctx.tiers, ctx.register)).stages.map((s) => s.id).slice(-3), ["document", "final-review", "approve-merge"]);
});

test("review 2: a wrong closing bracket fails fast instead of looping", () => {
  for (const fm of ["tools: [read}]", "tools: [read, search}", "tools: {a: 1]"]) {
    const started = Date.now();
    assert.equal(splitFrontMatter(`---\nname: x\ndescription: wrong bracket test case\n${fm}\n---\nbody`).fields, null, fm);
    assert.ok(Date.now() - started < 2000, fm);
  }
});

test("review 2: stops ignore ordinary words and read-only commands, and catch SetEnvironmentVariable", () => {
  for (const t of ["Re-apply the rate-card rounding fix", "pre-apply validation message", "run git merge-base HEAD main to find the base", "check the git log for the merge that broke it", "git stash push the work", "az deployment group what-if -g rg -f main.bicep", "az deployment group show -g rg -n x"]) {
    assert.deepEqual(stopConditions({ text: t }), [], t);
  }
  for (const t of ["[Environment]::SetEnvironmentVariable('CCOF_LIVE_TESTS', '1')", "pwsh ./Invoke-StagedDeployment.ps1 -Stage 5 -Apply", "az deployment group create -g rg -f main.bicep", "git push", "git merge feature"]) {
    assert.ok(stopConditions({ text: t }).some((s) => s.id === "production-operation"), t);
  }
});

test("review 2: a folder is never evidence, with or without the tracked-file list", () => {
  const r = ret({ evidenceRefs: ["docs:1"] });
  assert.match(returnProblems(r, packet(), { ...ctx, files: undefined } as any).join(), /not a tracked file/);
});
// ---- Independent review, round 3 ----
test("review 3: commands in backticks, quotes or at the end of a sentence still stop", () => {
  for (const t of ["run `git push`", "then git push.", '"git push"', "run `az group delete`", "`-Apply` to stage 5", "use 'git merge feature'.", "(-MakeCurrent)"]) {
    assert.ok(stopConditions({ text: t }).some((s) => s.id === "production-operation"), t);
  }
});

test("review 3: the scope check takes a writer's stage from its role, not from its label", () => {
  const impl = packet({ taskId: "w-implementer", role: "implementer", tools: ["read", "search", "edit", "execute"], allowedPaths: ["src/cost/rate-card.ts", "docs/CHARGEBACK.md"], stage: "review" });
  const docs = packet({ taskId: "w-documentation-specialist", role: "documentation-specialist", tools: ["read", "search", "edit"], allowedPaths: ["docs/CHARGEBACK.md"], stage: "document" });
  assert.match(scopeConflicts([impl, docs], reg, ctx.files).join(), /may write the same files|writers at the same time/);
  const file = path.join(tmp, "packets.json");
  writeFileSync(file, JSON.stringify([impl, docs]));
  const r = run(["check-scopes", file], root);
  assert.equal(r.code, 1);
  assert.match(r.text, /implementer runs only in implement/);
});