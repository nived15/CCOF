// Single writer and the evaluator-optimiser loop (agentic A5, ADR-0062). Subagents that share a folder share its
// files (VS Code subagent documentation: "separate contexts don't guarantee separate files"), so the harness checks
// that at most one writer is active per workspace and that writer scopes never overlap. Retries are bounded and a
// repeated failure goes to a person.

import { globToRegExp } from "../classify-change.mjs";
import { ROLE_STAGES } from "./contract.mjs";

const literalPrefix = (g) => g.split(/[*?]/)[0];
// Two globs overlap when a tracked file matches both, or one's literal prefix contains the other's.
export function globsOverlap(a, b, files = []) {
  if (files.some((f) => globToRegExp(a).test(f) && globToRegExp(b).test(f))) return true;
  const pa = literalPrefix(a);
  const pb = literalPrefix(b);
  if (pa === a && pb === b) return a === b;
  return pa.startsWith(pb) || pb.startsWith(pa);
}

// packets: delegation packets; registry: roles.json. A writer's stage comes from its role (implement or document), so
// two writers in one workspace and one stage run at the same time: a conflict. Writers in different stages run one
// after another, but their scopes must still not overlap: one file has one writer per task. Returns conflicts as text.
export function scopeConflicts(packets, registry, files = []) {
  const out = [];
  const writers = packets.filter((p) => registry.roles.find((r) => r.id === p.role)?.writes);
  // A writer has exactly one stage, so take it from the role; a wrong label cannot make two writers look sequential.
  const stage = (p) => ROLE_STAGES[p.role]?.length === 1 ? ROLE_STAGES[p.role][0] : (p.stage ?? "implement");
  const groups = new Map();
  for (const p of writers) {
    const key = `${p.workspace ?? "shared"} in stage ${stage(p)}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const [key, ps] of groups) if (ps.length > 1) out.push(`workspace ${key}: ${ps.map((p) => p.taskId).join(", ")} are writers at the same time (single writer per workspace)`);
  for (let i = 0; i < writers.length; i++) {
    for (let j = i + 1; j < writers.length; j++) {
      const [a, b] = [writers[i], writers[j]];
      const hit = a.allowedPaths.flatMap((x) => b.allowedPaths.filter((y) => globsOverlap(x, y, files)).map((y) => `${x} ~ ${y}`));
      if (hit.length) out.push(`${a.taskId} and ${b.taskId} may write the same files (${hit.slice(0, 3).join("; ")})`);
      const iso = [a, b].filter((p) => String(p.workspace ?? "").startsWith("isolated:"));
      if (iso.length && iso.some((p) => !p.integrationOwner)) out.push(`${a.taskId} and ${b.taskId}: an isolated workspace needs an integration owner`);
    }
  }
  return out;
}
// history: [{ attempt, checks: [{ id, state, signature }] }] with state PASS, FAIL, INFRA_ERROR, TIMEOUT or STOP.
// Returns { action: done | retry | escalate | stop, reason, feedback }.
export function nextAction(history, limits) {
  if (!history.length) return { action: "retry", reason: "no attempt yet", feedback: [] };
  const last = history.at(-1);
  if (!Array.isArray(last.checks) || !last.checks.length) return { action: "escalate", reason: "the run produced no checks; an empty run is not a pass", feedback: [] };
  const failing = last.checks.filter((c) => c.state !== "PASS");
  if (!failing.length) return { action: "done", reason: `all ${last.checks.length} checks pass`, feedback: [] };
  const feedback = failing.slice(0, 10).map((c) => `${c.id}: ${c.state}${c.signature ? ` (${String(c.signature).slice(0, 120)})` : ""}`);
  if (failing.some((c) => c.state === "STOP")) return { action: "stop", reason: "a check needs a human decision", feedback };
  if (failing.some((c) => c.state === "INFRA_ERROR" || c.state === "TIMEOUT")) return { action: "escalate", reason: "infrastructure failure or timeout; retrying code will not fix it", feedback };
  if (history.length >= limits.maxAttempts) return { action: "escalate", reason: `attempt limit ${limits.maxAttempts} reached`, feedback };
  const sig = (h) => h.checks.filter((c) => c.state !== "PASS").map((c) => `${c.id}|${c.signature ?? ""}`).sort().join("\n");
  const recent = history.slice(-limits.maxSameFailure);
  if (recent.length === limits.maxSameFailure && recent.every((h) => sig(h) === sig(last))) return { action: "escalate", reason: `the same failure ${limits.maxSameFailure} times in a row; no progress`, feedback };
  return { action: "retry", reason: `attempt ${history.length} of ${limits.maxAttempts} failed`, feedback };
}
