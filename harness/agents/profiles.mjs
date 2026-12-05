// Custom agent profile and skill checks (agentic A5, ADR-0062, docs/harness/ORCHESTRATION.md). A profile's tools are
// enforced by the Copilot runtime, not here; these checks keep each profile equal to its approved role in
// harness/agents/roles.json, refuse fields or tools a runtime would ignore or widen, and flag anything not portable.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseYaml } from "../lib/yaml-lite.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const loadRegistry = (root = ROOT) => JSON.parse(readFileSync(path.join(root, "harness", "agents", "roles.json"), "utf8"));
export const READ_ONLY_FORBIDDEN = ["edit", "execute", "agent", "web"];

export function splitFrontMatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(String(text));
  if (!m) return { fields: null, body: String(text) };
  let fields;
  try { fields = parseYaml(m[1]) ?? {}; } catch { fields = null; }
  return { fields: fields && typeof fields === "object" && !Array.isArray(fields) ? fields : null, body: m[2] };
}

// Canonical aliases for a tools value. "*" or a missing list means every tool; names with "/" are MCP or extension
// tools; anything else unknown is reported, because the runtimes silently ignore unknown names.
export function normalizeTools(value, aliases) {
  if (value === undefined || value === null) return { all: true, tools: [], unknown: [], namespaced: [] };
  const list = Array.isArray(value) ? value : String(value).split(",");
  const out = { all: false, tools: [], unknown: [], namespaced: [] };
  for (const raw of list.map((t) => String(t).trim()).filter(Boolean)) {
    if (raw === "*") { out.all = true; continue; }
    if (raw.includes("/")) { out.namespaced.push(raw); continue; }
    const canonical = Object.keys(aliases).find((k) => aliases[k].includes(raw.toLowerCase()));
    if (canonical) out.tools.push(canonical); else out.unknown.push(raw);
  }
  out.tools = [...new Set(out.tools)].sort();
  return out;
}

const PATH_REF = /(?<![\w./-])((?:tests|harness|src|infra|config|docs|scripts|analytics|admin|client|\.github)\/[A-Za-z0-9_.*/-]*[A-Za-z0-9_*/])/g;
export function missingPaths(text, root = ROOT) {
  return [...new Set([...String(text).matchAll(PATH_REF)].map((m) => m[1].replace(/\/$/, "")))]
    .filter((p) => !p.includes("*") && !existsSync(path.join(root, p)));
}

export function profileProblems(rel, text, registry, root = ROOT) {
  const out = [];
  const role = registry.roles.find((r) => r.file === rel);
  if (!role) return [`${rel}: unknown role (not in harness/agents/roles.json)`];
  const { fields, body } = splitFrontMatter(text);
  if (!fields) return [`${rel}: no valid front matter`];
  const stem = path.basename(rel).replace(/\.agent\.md$/, "");
  for (const k of Object.keys(fields)) if (!registry.portableFields.includes(k)) out.push(`${rel}: field "${k}" is not portable across Copilot CLI, VS Code and the cloud agent`);
  if (typeof fields.description !== "string" || fields.description.trim().length < 20) out.push(`${rel}: description is required (at least 20 characters)`);
  if (fields.name !== stem) out.push(`${rel}: name must be "${stem}"`);
  const t = normalizeTools(fields.tools, registry.toolAliases);
  if (t.all) out.push(`${rel}: tools must be an explicit list ("*" or no list gives every tool)`);
  for (const u of t.unknown) out.push(`${rel}: unknown tool "${u}" (runtimes ignore it silently)`);
  for (const n of t.namespaced) out.push(`${rel}: MCP or extension tool "${n}" is not approved for any role`);
  if (t.tools.join() !== [...role.tools].sort().join()) out.push(`${rel}: tools [${t.tools.join(", ")}] differ from the approved [${[...role.tools].sort().join(", ")}]`);
  if (!role.writes) for (const f of READ_ONLY_FORBIDDEN.filter((x) => t.tools.includes(x) && !(role.kind === "supervisor" && ["execute", "agent"].includes(x)))) out.push(`${rel}: read-only role has "${f}"`);
  if (role.kind !== "supervisor" && t.tools.includes("agent")) out.push(`${rel}: only the coordinator may delegate`);
  if (role.writes && fields["disable-model-invocation"] !== true) out.push(`${rel}: a writer must set disable-model-invocation: true, so only a person starts it`);
  if (!role.writes && fields["disable-model-invocation"] === true) out.push(`${rel}: a delegated role must allow model invocation`);
  if (body.length > registry.maxBodyChars) out.push(`${rel}: body over ${registry.maxBodyChars} characters (GitHub limit)`);
  for (const need of [".github/copilot-instructions.md", "docs/harness/ORCHESTRATION.md"]) if (!body.includes(need)) out.push(`${rel}: body must name ${need}`);
  if (role.kind !== "supervisor" && !/## Return/.test(body)) out.push(`${rel}: body must define the return under "## Return"`);
  for (const p of missingPaths(body, root)) out.push(`${rel}: names ${p}, which does not exist`);
  return out;
}

export function skillProblems(rel, text, registry, root = ROOT) {
  const out = [];
  const { fields, body } = splitFrontMatter(text);
  if (!fields) return [`${rel}: no valid front matter`];
  const folder = path.basename(path.dirname(rel));
  for (const k of Object.keys(fields)) if (!registry.skillFields.includes(k)) out.push(`${rel}: field "${k}" is not used by CCOF skills`);
  if (fields.name !== folder) out.push(`${rel}: name must equal its folder "${folder}"`);
  if (typeof fields.description !== "string" || fields.description.trim().length < 20) out.push(`${rel}: description is required`);
  if (!body.includes(".github/copilot-instructions.md")) out.push(`${rel}: body must name .github/copilot-instructions.md`);
  for (const p of missingPaths(body, root)) out.push(`${rel}: names ${p}, which does not exist`);
  return out;
}

// Every file in .github/agents is an approved role and every role has its file; every skill folder has SKILL.md.
export function directoryProblems(root, registry) {
  const out = [];
  const dir = path.join(root, ".github", "agents");
  const present = existsSync(dir) ? readdirSync(dir).map((f) => `.github/agents/${f}`) : [];
  for (const f of present) if (!registry.roles.some((r) => r.file === f)) out.push(`${f}: unknown role (not in harness/agents/roles.json)`);
  for (const r of registry.roles) if (!present.includes(r.file)) out.push(`${r.file}: missing profile for role ${r.id}`);
  for (const f of present.filter((p) => registry.roles.some((r) => r.file === p))) out.push(...profileProblems(f, readFileSync(path.join(root, f), "utf8"), registry, root));
  const skills = path.join(root, ".github", "skills");
  if (existsSync(skills)) {
    for (const s of readdirSync(skills)) {
      const rel = `.github/skills/${s}/SKILL.md`;
      if (!existsSync(path.join(root, rel))) out.push(`.github/skills/${s}: no SKILL.md`);
      else out.push(...skillProblems(rel, readFileSync(path.join(root, rel), "utf8"), registry, root));
    }
  }
  return out;
}

// Fields and tools that a runtime would ignore (so the profile would not behave as written there).
export function unsupportedIn(fields, registry, runtime) {
  const rt = registry.runtimes[runtime];
  if (!rt) return [`unknown runtime ${runtime}`];
  const out = Object.keys(fields).filter((k) => !rt.fields.includes(k)).map((k) => `field ${k}`);
  const t = normalizeTools(fields.tools, registry.toolAliases);
  for (const tool of t.tools) if (!rt.tools.includes(tool)) out.push(`tool ${tool}`);
  if (fields.handoffs && !rt.handoffs) out.push("handoffs");
  if (fields.agents && !rt.subagentAllowList) out.push("agents allow-list");
  return [...new Set(out)];
}
