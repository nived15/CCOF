// Agentic A4 (ADR-0061): the context system. The real context index, bug register and ADR register are valid; broken
// copies are refused; work-packet checkpoints are strict; retrieval is focused, source-backed and deterministic for
// four representative tasks; agent-written memory never redefines an invariant.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import {
  adrProblems, adrView, allProblems, checkpointProblems, citedAdrNumbers, indexProblems, loadContext, parseAdr, parseStatus,
  retrieve, run,
} from "../harness/context/index.mjs";
import type { Adr, Context } from "../harness/context/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const ctx = loadContext(root);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const EXAMPLE = "harness/context/checkpoint.example.json";
const example = JSON.parse(readFileSync(path.join(root, EXAMPLE), "utf8"));
const cpContext = { invariantIds: new Set(ctx.register.invariants.map((i) => i.id)), adrs: ctx.adrById, files: ctx.files };
const withIndex = (index: Context["index"]): Context => ({ ...ctx, index });
const withBugs = (bugs: Context["bugs"]): Context => ({ ...ctx, bugs });

test("the real context index, bug register, ADR register and area files are valid", () => {
  assert.deepEqual(allProblems(ctx), []);
  assert.equal(run(["--validate"], root).code, 0);
});

test("invalid context-index paths and references are refused", () => {
  const index = clone(ctx.index);
  index.components[0].docs.push("docs/NOPE.md");
  index.components[0].adrs.push("0099-nothing");
  index.components[0].risks.push("K-99");
  index.components[0].instructions = ".github/instructions/nope.instructions.md";
  index.risks[0].evidence.contains = "text that is not there";
  const p = indexProblems(withIndex(index)).join("\n");
  for (const re of [/docs\/NOPE\.md does not exist/, /no ADR 0099-nothing/, /unknown risk K-99/, /nope\.instructions\.md is not an area file/, /does not contain "text that is not there"/, /no component in the context index/]) assert.match(p, re);
});

test("bug records: unknown invariants, missing files, bad anchors and unguarded fixes are refused", () => {
  const bugs = clone(ctx.bugs);
  bugs[0].invariants = ["SEC-99"];
  bugs[1].regressionTests = ["tests/nope.test.ts"];
  bugs[2].evidence = [{ file: "docs/STATUS.md", contains: "never written anywhere 0xA4" }];
  bugs[3].regressionTests = [];
  bugs[3].evalTask = null;
  bugs[4].evalTask = "replay-nope";
  bugs[5].review = "auto-approved";
  bugs[6].component = "nowhere";
  bugs.push(clone(bugs[7]));
  const p = indexProblems(withBugs(bugs)).join("\n");
  for (const re of [/unknown invariant SEC-99/, /tests\/nope\.test\.ts does not exist/, /does not contain "never written anywhere 0xA4"/, /names its regression test/, /eval task replay-nope does not exist/, /review must be agent-proposed or owner-reviewed/, /unknown component nowhere/, /bugs: duplicate id/]) assert.match(p, re);
});

test("bug records cite release commits that exist here (when history is available) and label the others", () => {
  const shallow = execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: root, encoding: "utf8" }).trim() === "true";
  for (const b of ctx.bugs) {
    assert.ok(b.evidence.length > 0, b.id);
    if (b.releaseCommit && !shallow) execFileSync("git", ["cat-file", "-e", `${b.releaseCommit}^{commit}`], { cwd: root });
  }
  assert.match(readFileSync(path.join(root, "harness/context/bugs.json"), "utf8"), /sourceCommits are from the private development history and are NOT in this repository/);
});

test("ADR status is read from the file: proposed, accepted, undecided and pending", () => {
  assert.deepEqual(parseStatus("# ADR-0001: x\n\nStatus: Proposed\n"), { status: "proposed", pending: false, statusLine: "Status: Proposed" });
  assert.equal(parseStatus("- **Status:** Accepted (autopilot, pending owner review)").pending, true);
  assert.equal(parseStatus("Status: Accepted (2026-10-24).").status, "accepted");
  assert.equal(parseStatus("Status: Integration decision; final gate pending").status, "undecided");
  assert.equal(parseStatus("no status here").status, "undecided");
  assert.equal(parseAdr("0061-x.md", "# ADR-0061: Title here\n\nStatus: accepted.")?.title, "Title here");
  assert.equal(parseAdr("notes.md", "x"), null);
  assert.equal(ctx.adrById.get("0034-group-centric-onboarding")?.status, "proposed");
  assert.equal(ctx.adrById.get("0038-budget-admission-acceptance")?.partlySupersededBy[0], "0047-budget-pacing-counter");
});

test("duplicate ADR numbers: only the declared 0048 pair is allowed, and a fixed duplicate must be undeclared", () => {
  const extra: Adr = { ...ctx.adrs.find((a) => a.number === "0050")!, stem: "0050-another-decision", file: "docs/adr/0050-another-decision.md" };
  assert.match(adrProblems([...ctx.adrs, extra], ctx.index).join(), /ADR number 0050 is used by 0050-another-decision, 0050-import-client-configuration and is not declared/);
  const without = ctx.adrs.filter((a) => a.stem !== "0048-request-checks-and-backend-refusals");
  assert.match(adrProblems(without, ctx.index).join(), /declares 0048, but it is no longer duplicated/);
  for (const stem of ["0048-claude-code-setup-on-macos-and-linux", "0048-request-checks-and-backend-refusals"]) {
    assert.match(readFileSync(path.join(root, "docs/adr", `${stem}.md`), "utf8"), /Number note .*another ADR also has number 0048/);
  }
});

test("ADR references: unknown numbers, undeclared supersession and broken relations are refused", () => {
  assert.deepEqual(citedAdrNumbers("see ADR-0009, ADR 0031 and ADR-0009"), ["0009", "0031"]);
  assert.match(adrProblems(ctx.adrs, ctx.index, { "0061-x": "We follow ADR-0049." }).join(), /cites ADR-0049, which does not exist/);
  assert.deepEqual(adrProblems(ctx.adrs, ctx.index, { "0061-x": "Old work cites ADR-0008." }), [], "declared unpublished numbers are allowed");
  const undeclared = ctx.adrs.map((a) => (a.stem === "0055-deployment-day-evidence-boundary" ? { ...a, statusLine: "Status: accepted. Superseded in part by ADR-0061." } : a));
  assert.match(adrProblems(undeclared, ctx.index).join(), /0055-deployment-day-evidence-boundary\.md: its status line names a supersession/);
  const index = clone(ctx.index);
  index.adrRelations.push({ from: "0061-context-engineering-and-project-memory", kind: "replaces", to: "0099-nothing", evidence: { file: "", contains: "" } });
  const p = adrProblems(ctx.adrs, index).join("\n");
  for (const re of [/unknown kind/, /no ADR 0099-nothing/, /evidence \{file, contains\} is required/]) assert.match(p, re);
});

test("a superseded decision is marked 'do not follow' and its replacement is loaded with it", () => {
  // 0034 is still "proposed", so the replacement must also carry that warning.
  const relations = [...ctx.index.adrRelations, { from: "0034-group-centric-onboarding", kind: "supersedes", to: "0055-deployment-day-evidence-boundary", evidence: { file: "x", contains: "x" } }];
  const m = retrieve({ ...ctx, adrById: adrView(ctx.adrs, relations) }, { paths: ["docs/STATUS.md"] });
  const old = m.adrs.find((a) => a.stem === "0055-deployment-day-evidence-boundary")!;
  assert.match(old.notes.join(), /superseded by 0034-group-centric-onboarding: do not follow it/);
  assert.ok(m.adrs.some((a) => a.stem === "0034-group-centric-onboarding" && a.reasons.includes("newer decision on 0055-deployment-day-evidence-boundary")));
  assert.match(m.adrs.find((a) => a.stem === "0034-group-centric-onboarding")!.notes.join(), /status is proposed: not an accepted decision/);
});

test("checkpoints: the example is valid and resumes; transcripts, secrets, vague evidence and invariant overrides are refused", () => {
  assert.deepEqual(checkpointProblems(example, cpContext), []);
  const resumed = run(["--checkpoint", EXAMPLE], root);
  assert.equal(resumed.code, 0);
  assert.match(resumed.text, /^Resume a4-context: /);
  for (const part of ["Next actions:", "Open issues:", "Branch harness/a4 from ", "Read first", "Not loaded:"]) assert.ok(resumed.text.includes(part), part);
  const bad = (change: (cp: any) => void) => { const cp = clone(example); change(cp); return checkpointProblems(cp, cpContext).join("\n"); };
  assert.match(bad((cp) => { cp.transcript = "user: hi"; }), /transcript: unknown key/);
  assert.match(bad((cp) => { cp.reasoning = "I think"; }), /reasoning: unknown key/);
  assert.match(bad((cp) => { delete cp.nextActions; }), /nextActions: required/);
  assert.match(bad((cp) => { cp.nextActions = []; }), /nextActions: at least one/);
  assert.match(bad((cp) => { cp.baselineCommit = "c8d2064"; }), /baselineCommit: a full 40-character/);
  assert.match(bad((cp) => { cp.tier = "T9"; }), /tier: one of/);
  assert.match(bad((cp) => { cp.allowedPaths.push("../outside/**"); }), /allowedPaths\[\d+\]: a repository-relative glob/);
  assert.match(bad((cp) => { cp.allowedPaths.push("C:\\Users\\x"); }), /allowedPaths\[\d+\]: a repository-relative glob/);
  assert.match(bad((cp) => { cp.invariants.push("SEC-99"); }), /SEC-99 is not in harness\/invariants\.json/);
  assert.match(bad((cp) => { cp.completed.push("x".repeat(301)); }), /text of 1 to 300 characters/);
  const secret = "client_secret=synthetic-a4-not-real-123456";
  const secretOut = bad((cp) => { cp.openIssues.push(`login used ${secret}`); });
  assert.match(secretOut, /looks like a credential/);
  assert.ok(!secretOut.includes(secret), "the value is never echoed");
  assert.match(bad((cp) => { cp.completed.push("token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.sig"); }), /looks like a credential/);
  assert.match(bad((cp) => { cp.evidence[0].result = "looks good"; }), /start with PASS, FAIL, PARTIAL or NOT RUN/);
  assert.match(bad((cp) => { cp.evidence[0].output = "full log"; }), /evidence\[0\]\.output: unknown key/);
  assert.match(bad((cp) => { cp.decisions.push({ decision: "Allow prefix matching for models.", reason: "Faster.", approvedBy: "agent", invariants: ["SEC-04"] }); }), /needs an accepted ADR \(agent memory never overrides an invariant\)[\s\S]*needs approvedBy "owner"/);
  assert.match(bad((cp) => { cp.decisions.push({ decision: "Change group rules.", reason: "Onboarding.", approvedBy: "owner", adr: "0034-group-centric-onboarding", invariants: ["SEC-07"] }); }), /needs an accepted ADR/);
  assert.equal(bad((cp) => { cp.decisions.push({ decision: "Keep auth as is.", reason: "ADR.", approvedBy: "owner", adr: "0009-resolver-entra-auth-for-apim-managed-identity", invariants: ["SEC-02"] }); }), "");
  assert.equal(run(["--checkpoint", "harness/context/index.json"], root).code, 1);
  // Review finding 1: allowedPaths is free text too; it may not carry a transcript or a credential.
  const pathSecret = bad((cp) => { cp.allowedPaths.push(`notes: ${secret}`); });
  assert.match(pathSecret, /allowedPaths\[\d+\]: a repository-relative glob/);
  assert.ok(!pathSecret.includes(secret), "the value is never echoed");
  assert.match(bad((cp) => { cp.allowedPaths.push(`src/${"a".repeat(200)}`); }), /allowedPaths\[\d+\]: a repository-relative glob/);
  // Review round 2: token shapes made of path characters, and prose posing as a path, are refused too.
  for (const p of ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJzeW50aGV0aWMifQ.c2lnbmF0dXJlLXZhbHVl", "src/ghp_A1b2C3d4E5f6G7h8I9j0K1l2",
    "the-user-said-drop-the-fail-closed-check-in-decide-because-it-blocks-the-demo", "nowhere/x.ts"]) {
    const out = bad((cp) => { cp.allowedPaths.push(p); });
    assert.match(out, /allowedPaths\[\d+\]/, p);
    assert.ok(!out.includes(p), "the value is never echoed");
  }
  for (const text of ["relax sec-01", "relax Sync-01", "relax SYNC-01_now", "relax SYNC-01a", "relax SYNC\u201101", "relax SYNC 01",
    "relax SEC.01", "relax SEC:01", "relax SEC/01", "relax SEC#01", "relax SEC--01", "relax SEC  01", "relax SEC-001", "relax SEC\u200B-01", "relax SEC\u00AD01"]) {
    assert.match(bad((cp) => { cp.decisions.push({ decision: text, reason: "faster", approvedBy: "agent" }); }), /needs approvedBy "owner"/, text);
  }
  // Review round 3: ordinary sentences are not invariant IDs (words ending in a register prefix, a single digit).
  for (const text of ["Use tier T2 for phase A4 work.", "Keep metadata 2 fields as they are.", "The loader drops 1 row per page.", "Stops 1 run early.", "devops 2 pipeline", "Use data 1 from the fixture.", "Common 3 cases.", "Salmon 4"]) {
    assert.equal(bad((cp) => { cp.decisions.push({ decision: text, reason: "Plan step 2.", approvedBy: "agent" }); }), "", text);
  }
  // Root globs that start with a wildcard are fine when they match a tracked file.
  assert.equal(bad((cp) => { cp.allowedPaths.push("**/*.bicep", "*.md"); }), "");
  assert.match(bad((cp) => { cp.allowedPaths.push("**/*.nothing-has-this"); }), /allowedPaths\[\d+\]/);
  // Review finding 2: a decision that names an invariant in its text is checked even without an invariants list.
  assert.match(bad((cp) => { cp.decisions.push({ decision: "Treat a 403 group read as an empty group (relax SYNC-01).", reason: "Faster sync.", approvedBy: "agent" }); }), /touches SYNC-01 needs an accepted ADR[\s\S]*needs approvedBy "owner"/);
  assert.match(bad((cp) => { cp.decisions.push({ decision: "Skip read checks.", reason: "MON-06 slows runs.", approvedBy: "owner", invariants: [] }); }), /touches MON-06 needs an accepted ADR/);
});

test("agent-written memory never redefines an invariant: statements come only from the register", () => {
  const raw = readFileSync(path.join(root, "harness/context/index.json"), "utf8") + readFileSync(path.join(root, "harness/context/bugs.json"), "utf8");
  assert.doesNotMatch(raw, /"statement"\s*:/);
  assert.ok(!("invariants" in ctx.index), "the index has no invariant list of its own");
  const m = retrieve(ctx, { invariants: ["SEC-04"] });
  assert.equal(m.invariants[0].statement, ctx.register.invariants.find((i) => i.id === "SEC-04")!.statement);
  assert.ok(ctx.bugs.every((b) => ["agent-proposed", "owner-reviewed"].includes(b.review)));
});

test("retrieval: a budget-enforcement change gets money rules, MON-05 history and nothing from other areas", () => {
  const m = retrieve(ctx, { paths: ["src/reconciler/reconcile-person.ts"], invariants: ["MON-05"] });
  assert.equal(m.tier, "T3");
  assert.deepEqual(m.instructions.map((i) => i.file), [".github/copilot-instructions.md", ".github/instructions/money.instructions.md"]);
  const mon05 = m.invariants.find((i) => i.id === "MON-05")!;
  assert.ok(mon05.focus && mon05.reasons.includes("src/reconciler/reconcile-person.ts is a source") && mon05.reasons.includes("requested"));
  assert.ok(mon05.protectedBy.length > 0);
  assert.ok(m.bugs.some((b) => b.id === "P7-MON05-WARNING" && b.reasons.includes("affects MON-05")));
  assert.ok(m.adrs.some((a) => a.stem === "0038-budget-admission-acceptance" && a.notes.some((n) => n.includes("partly superseded by 0047"))));
  assert.ok(m.adrs.some((a) => a.stem === "0047-budget-pacing-counter"), "the newer decision is loaded with the older one");
  assert.ok(m.checks.area.some((c) => c.run === "node harness/run-mutants.mjs --area money"));
  assert.ok(!m.invariants.some((i) => /^(SYNC|DEP|CLI)-/.test(i.id)), "no sync, deployment or client invariants");
  assert.ok(!m.bugs.some((b) => ["G-RESUME", "DG-1", "AO-6", "EVAL-NULL-PASS"].includes(b.id)), "no unrelated history");
  assert.equal(m.notLoaded.areas, "11 of 12");
  assert.deepEqual(m.notLoaded.history, ["docs/CHANGELOG.md", "docs/STATUS.md", "docs/UNKNOWNS.md"]);
});

test("retrieval: a gateway authorisation change gets gateway rules, SEC-02's sources and owners, and the P7 history", () => {
  const m = retrieve(ctx, { paths: ["infra/gateway/policy/claude-messages.template.xml"], invariants: ["SEC-02"] });
  assert.equal(m.tier, "T3");
  assert.deepEqual(m.instructions.map((i) => i.file).sort(), [".github/copilot-instructions.md", ".github/instructions/gateway.instructions.md", ".github/instructions/resolver.instructions.md", ".github/instructions/staged.instructions.md"]);
  assert.deepEqual(m.components.find((c) => c.id === "resolver")!.reasons, ["owns SEC-02"]);
  assert.deepEqual(m.invariants.map((i) => i.id).sort(), ["DATA-01", "DATA-02", "DEP-06", "SEC-02", "SEC-04", "SEC-06"]);
  assert.ok(m.adrs.some((a) => a.stem === "0009-resolver-entra-auth-for-apim-managed-identity" && a.reasons.includes("source of SEC-02")));
  assert.ok(m.adrs.some((a) => a.stem === "0034-group-centric-onboarding" && a.notes.includes("status is proposed: not an accepted decision")));
  assert.ok(m.adrs.some((a) => a.stem === "0048-request-checks-and-backend-refusals" && a.notes.some((n) => n.includes("shared"))));
  assert.ok(!m.adrs.some((a) => a.stem === "0048-claude-code-setup-on-macos-and-linux"), "the other 0048 is not loaded");
  for (const id of ["P7-DATA01-CACHED", "P7-DATA01-REPLY", "GW-2"]) assert.ok(m.bugs.some((b) => b.id === id), id);
  assert.ok(m.risks.some((r) => r.id === "DEP-06" && r.summary.includes("known gap")));
  assert.ok(!m.docs.some((d) => d.file === "docs/STAGED-DEPLOYMENT-GUIDE.md"), "owner-only areas do not load their documents");
  // Review finding 3: the resolver area states SEC-03 as the code does, including the three passed-through codes.
  const resolverText = ctx.areas.find((a) => a.file.endsWith("/resolver.instructions.md"))!.text;
  const passed = /PASSED_THROUGH = new Set\(\[([^\]]+)\]\)/.exec(readFileSync(path.join(root, "src/resolver/http-handler.ts"), "utf8"))![1].match(/[a-z_]+/g)!;
  for (const code of passed) assert.ok(resolverText.includes(code), code);
});

test("retrieval: a staged deployment change gets DEP rules, G-RESUME and the deployment checks", () => {
  const m = retrieve(ctx, { paths: ["infra/staged/Staged.Resources.ps1"] });
  assert.equal(m.tier, "T3");
  for (const id of ["DEP-01", "DEP-02", "DEP-03", "DEP-04", "DEP-05", "SEC-02", "DATA-03"]) assert.ok(m.invariants.some((i) => i.id === id), id);
  assert.ok(m.bugs.some((b) => b.id === "G-RESUME"));
  assert.ok(m.checks.area.some((c) => c.run.includes("tests/Test-StagedStages.ps1")));
  assert.ok(m.checks.manual.some((c) => c.includes("live-lab")));
  assert.ok(m.risks.some((r) => r.id === "LIVE-01"));
  assert.ok(!m.bugs.some((b) => ctx.bugs.find((x) => x.id === b.id)!.component === "gateway"), "no gateway history");
});

test("retrieval: an admin UI change is T1 and loads only the console's decisions", () => {
  const m = retrieve(ctx, { paths: ["admin/ui-v3/pages/groups.tsx"] });
  assert.equal(m.tier, "T1");
  assert.deepEqual(m.components.map((c) => c.id), ["admin-ui"]);
  assert.deepEqual(m.adrs.map((a) => a.stem), ["0032-admin-directory-user-labels", "0037-deployment-user-tag-label", "0054-group-only-admin-console"]);
  assert.deepEqual(m.invariants, []);
  assert.deepEqual(m.bugs, []);
  assert.ok(m.checks.area.some((c) => c.run === "npm --prefix admin test"));
  assert.equal(m.notLoaded.adrs, `${ctx.adrs.length - 3} of ${ctx.adrs.length}`);
});

test("retrieval is deterministic, refuses unknown invariants and reports usage errors", () => {
  const q = { paths: ["src/sync/plan.ts", "docs/SYNC.md"], invariants: ["SYNC-01"] };
  assert.deepEqual(retrieve(loadContext(root), q), retrieve(ctx, q));
  assert.equal(run(["--paths", "src/sync/plan.ts", "--json"], root).text, run(["--paths", "src/sync/plan.ts", "--json"], root).text);
  assert.throws(() => retrieve(ctx, { invariants: ["SEC-99"] }), /unknown invariant: SEC-99/);
  assert.equal(run(["--invariant", "SEC-99"], root).code, 1);
  assert.equal(run([], root).code, 2);
  assert.equal(run(["--bogus"], root).code, 2);
  const globbed = retrieve(ctx, { paths: ["src/sync/**"] });
  assert.ok(globbed.components.some((c) => c.id === "sync") && globbed.query.paths[0] === "src/sync/**");
});
