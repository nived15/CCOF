// BUILD-PLAN P9 and agentic A4 (ADR-0061): the per-area Copilot guidance stays true. Each area file applies to the
// paths named here and lists every invariant whose code lives there. Every invariant ID, repository path and test
// command the guidance or the prompts mention exists (DOC-01 for agent guidance). A4 added eight areas, a size budget
// for the always-loaded instructions, common headings, no overlapping areas, ADR citation rules and bug learning.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { globToRegExp } from "../harness/classify-change.mjs";
import { areaAdrProblems, areaProblems, bugCitationProblems, loadContext } from "../harness/context/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const register = JSON.parse(readFileSync(path.join(root, "harness", "invariants.json"), "utf8")) as { invariants: { id: string; sources: string[] }[] };
const ids = new Set(register.invariants.map((i) => i.id));
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);

const AREAS: Record<string, string[]> = {
  gateway: ["infra/gateway/**"],
  money: ["src/reconciler/**", "src/cost/**", "src/usage/**", "config/rate-card.json"],
  staged: ["infra/staged/**", "**/*.bicep"],
  docs: ["docs/**"],
  resolver: ["src/resolver/**"],
  sync: ["src/sync/**"],
  contracts: [
    "src/contracts/**", "config/model-families.json", "config/contract-schedule.json", "config/core.answers.example.json",
    "config/core.answers.schema.json", "config/ha-recommendations.json", "config/stage-roles.json", "config/stage-roles.schema.json",
  ],
  "admin-api": ["admin/src/**", "admin/openapi.yaml"],
  "admin-ui": ["admin/ui-v3/**", "admin/ui/**", "admin/dev/**", "admin/Build-Ui.mjs"],
  client: ["client/**", "scripts/client/**"],
  analytics: ["analytics/**"],
  harness: ["harness/**", "tests/**", ".github/agents/**", ".github/skills/**"],
};
// The always-loaded instructions must not grow: the budget is their size before A4 (about 10,140 characters with LF\n// line endings), set by the repository. GitHub's guidance only says shorter is better (at most about 1,000 lines).
const GLOBAL_BUDGET = { chars: 10150, lines: 135 };
const PROMPTS = ["bugfix", "feature", "docs-change", "review"];
// Paths the guidance names on purpose because they are missing (recorded drift).
const KNOWN_MISSING = new Set(["infra/gateway/config/sample-pilot.json"]);

const guidance = [
  ...Object.keys(AREAS).map((a) => `.github/instructions/${a}.instructions.md`),
  ...PROMPTS.map((p) => `.github/prompts/${p}.prompt.md`),
].map((rel) => ({ rel, text: readFileSync(path.join(root, rel), "utf8") }));

function frontMatter(text: string): Record<string, string> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  assert.ok(m, "front matter");
  return Object.fromEntries(m[1].split(/\r?\n/).map((l) => /^(\w+):\s*"?(.*?)"?$/.exec(l)!).map((x) => [x[1], x[2]]));
}

test("each area file applies to the paths BUILD-PLAN P9 names, and no other area file exists", () => {
  assert.deepEqual(readdirSync(path.join(root, ".github", "instructions")).sort(), Object.keys(AREAS).map((a) => `${a}.instructions.md`).sort());
  for (const [area, globs] of Object.entries(AREAS)) {
    const fm = frontMatter(guidance.find((g) => g.rel.includes(`/${area}.`))!.text);
    assert.deepEqual(fm.applyTo.split(","), globs, area);
  }
});

test("each area file names every invariant whose code lives in its paths", () => {
  for (const [area, globs] of Object.entries(AREAS)) {
    const text = guidance.find((g) => g.rel.includes(`/${area}.`))!.text;
    const res = globs.map(globToRegExp);
    // ADRs record decisions; the code they describe decides which area owns the invariant.
    const owned = register.invariants.filter((i) => i.sources.some((s) => !s.startsWith("docs/adr/") && res.some((r) => r.test(s)))).map((i) => i.id);
    assert.deepEqual(owned.filter((id) => !new RegExp(`\\b${id}\\b`).test(text)), [], `${area} misses invariants`);
  }
});

test("every invariant ID the guidance and prompts mention is in the register", () => {
  for (const { rel, text } of guidance) {
    for (const [id] of text.matchAll(/\b(?:SEC|MON|SYNC|DATA|OPS|DEP|CLI|DOC)-\d{2}\b/g)) assert.ok(ids.has(id), `${rel}: ${id}`);
  }
});

test("every repository path and test glob the guidance and prompts mention exists", () => {
  const pattern = /(?<![\w./-])((?:tests|harness|src|infra|config|docs|scripts|analytics|admin|client|\.github)\/[A-Za-z0-9_.*/-]*[A-Za-z0-9_*/])/g;
  for (const { rel, text } of guidance) {
    for (const [, raw] of text.matchAll(pattern)) {
      if (KNOWN_MISSING.has(raw)) continue;
      const p = raw.replace(/\/$/, "");
      if (p.includes("*")) assert.ok(files.some((f) => globToRegExp(p).test(f)), `${rel}: ${raw} matches no file`);
      else assert.ok(existsSync(path.join(root, p)), `${rel}: ${raw} does not exist`);
    }
  }
  for (const missing of KNOWN_MISSING) assert.ok(!existsSync(path.join(root, missing)), `${missing} exists now: drop it from KNOWN_MISSING and fix the guidance`);
});

// VS Code prompt files name their agent with `agent:` (verified in the VS Code prompt-file reference, 2026-12-05;
// the older key was `mode:`). Copilot CLI does not read prompt files.
// VS Code prompt files name their agent with `agent:` (verified in the VS Code prompt-file reference, 2026-12-05;
// the older key was `mode:`). Copilot CLI does not read prompt files.
test("every prompt has a description, starts from the classifier, and only the review prompt is read-only", () => {
  assert.deepEqual(readdirSync(path.join(root, ".github", "prompts")).sort(), PROMPTS.map((p) => `${p}.prompt.md`).sort());
  for (const p of PROMPTS) {
    const { text } = guidance.find((g) => g.rel.endsWith(`/${p}.prompt.md`))!;
    const fm = frontMatter(text);
    assert.ok(fm.description?.length > 10, p);
    assert.equal(fm.agent, p === "review" ? "ask" : "agent", p);
    assert.equal(fm.mode, undefined, `${p}: use agent:, not the older mode:`);
    if (p !== "docs-change") assert.match(text, /node harness\/classify-change\.mjs/, p);
  }
});

// ---- Agentic A4 (ADR-0061) ----
const ctx = loadContext(root);
const globalText = readFileSync(path.join(root, ".github", "copilot-instructions.md"), "utf8").replace(/\r\n/g, "\n");

test("the always-loaded instructions stay within budget, keep every hard rule and point to the context tools", () => {
  assert.ok(globalText.length <= GLOBAL_BUDGET.chars, `${globalText.length} characters > ${GLOBAL_BUDGET.chars}`);
  assert.ok(globalText.split(/\r?\n/).length <= GLOBAL_BUDGET.lines, "too many lines");
  const rules = globalText.split("## Hard rules")[1]?.split("\n## ")[0] ?? "";
  for (let n = 1; n <= 9; n++) assert.match(rules, new RegExp(`^${n}\\. \\*\\*`, "m"), `hard rule ${n}`);
  // Each hard rule keeps its key wording (review finding: rules 3, 6 and 7 were not pinned). Changing a rule means
  // changing this list on purpose, with the owner's approval.
  const KEY: Record<number, string[]> = {
    1: ["**No Azure or Entra writes.**", "Never run `-Apply`, `-MakeCurrent`", "role assignments, or Graph writes"],
    2: ["**No paid model traffic.**", "Never set `CCOF_LIVE_TESTS=1` or `CCOF_LIVE_SMOKE=1`", "`scripts/Test-OwnerSmoke.ps1` or Stage 8"],
    3: ["**Never print, log, commit or paste tokens, secrets, connection strings or app-setting values.**", "Customer data goes only into gitignored `.env.*` folders"],
    4: ["**Never weaken a test to make it pass.**", "Do not delete, skip, loosen or re-baseline a test or golden file", "`CCOF_UPDATE_GOLDEN=1`"],
    5: ["**Never edit `config/rate-card.json` entries in place.**", "Close the old entry with `effectiveTo`"],
    6: ["**Never edit generated output**", "Change the source and re-render"],
    7: ["**Never push, merge, force-push or change branch protection unless the user explicitly allows it.**", "Work on a branch"],
    8: ["**Stop and ask**", "needs a new dependency", "`package.json`/lockfiles, `.github/workflows/`, or `.ironclad/charter.json`"],
    9: ["**Work only in an isolated, credential-free environment**", "Run `node harness/isolation/preflight.mjs`", "if it does not exit 0, stop and tell the owner"],
  };
  const flat = rules.replace(/\n[ \t]+/g, " ");
  for (const [n, phrases] of Object.entries(KEY)) {
    const rule = flat.split(new RegExp(`(?:^|\\n)${n}\\. `))[1]?.split(/\n\d\. /)[0] ?? "";
    for (const p of phrases) assert.ok(rule.includes(p), `hard rule ${n} lost: ${p}`);
  }
  for (const ref of ["docs/harness/AGENTIC-HANDOFF.md", "harness/context/get-context.mjs", "docs/harness/CONTEXT.md", ".github/instructions/"]) assert.ok(globalText.includes(ref), ref);
});

test("every area file has the common headings, supported front matter, and no file gets two area files", () => {
  assert.deepEqual(areaProblems(ctx.areas, files), []);
});

test("every invariant is named by at least one area file", () => {
  const all = ctx.areas.map((a) => a.text).join("\n");
  assert.deepEqual(register.invariants.map((i) => i.id).filter((id) => !new RegExp(`\\b${id}\\b`).test(all)), []);
});

test("area files cite only existing ADRs, name the file of a shared number, and say when a decision is not accepted", () => {
  assert.deepEqual(areaAdrProblems(ctx.areas, ctx.adrs, ctx.index), []);
});

test("each area file's past mistakes name every historical bug record of its area", () => {
  assert.deepEqual(bugCitationProblems(ctx.index.components, ctx.areas, ctx.bugs), []);
});

test("the rules reject overlapping, unsupported, incomplete, contradicting or unflagged area files", () => {
  const area = (file: string, applyTo: string, body: string, extra = "") => {
    const text = `---\napplyTo: "${applyTo}"\n${extra}---\n\n# T\n\n${body}`;
    const checks = /```powershell\n([\s\S]*?)```/.exec(text)?.[1].split("\n").filter(Boolean) ?? [];
    return { file, applyTo: applyTo.split(","), checks, headings: [...text.matchAll(/^## (.+?)\s*$/gm)].map((m) => m[1]), text };
  };
  const full = "## Purpose\nx\n## Invariants\nx\n## Key files\nx\n## Decisions\nx\n## Past mistakes\nx\n## Checks\n```powershell\nnode --test tests/a.test.ts\n```\n## Do not\nx\n";
  const sample = ["src/a.ts", "src/b/c.ts", "docs/x.md"];
  const msgs = (areas: ReturnType<typeof area>[]) => areaProblems(areas, sample).join("\n");
  assert.match(msgs([area("a", "src/**", full), area("b", "src/b/**", full), area("d", "docs/**", full)]), /more than one area file applies/);
  assert.match(msgs([area("a", "src/**", full), area("d", "docs/**", full, "mode: agent\n")]), /unsupported front matter/);
  assert.match(msgs([area("a", "/src/**", full), area("d", "docs/**", full)]), /unsupported applyTo glob/);
  assert.match(msgs([area("a", "src\\**", full), area("d", "docs/**", full)]), /unsupported applyTo glob/);
  assert.match(msgs([area("a", "src/**", full.replace("## Do not\nx\n", "")), area("d", "docs/**", full)]), /missing heading "## Do not"/);
  assert.match(msgs([area("a", "src/**", `${full}You may run -Apply to check.\n`), area("d", "docs/**", full)]), /forbidden action without limiting/);
  assert.match(msgs([area("a", "src/a.ts", full), area("d", "docs/**", full)]), /src\/b\/c\.ts: no area file applies/);
  const proposed = area("a", "src/**", `${full}- ADR-0034 group onboarding.\n- ADR-0048 request checks.\n- ADR-0049 nothing.\n`);
  const adrMsgs = areaAdrProblems([proposed], ctx.adrs, ctx.index).join("\n");
  assert.match(adrMsgs, /ADR-0034 is proposed; say so/);
  assert.match(adrMsgs, /ADR-0048 is shared; name the file/);
  assert.match(adrMsgs, /cites ADR-0049, which does not exist/);
  const bug = { ...ctx.bugs[0], id: "HIST-NEW", component: ctx.bugs[0].component };
  assert.match(bugCitationProblems(ctx.index.components, ctx.areas, [bug]).join(), /does not name bug HIST-NEW/);
});