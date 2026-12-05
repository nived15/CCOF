# Context and project memory for agents (agentic A4)

Decision: [ADR-0061](../adr/0061-context-engineering-and-project-memory.md). Plan: [AGENTIC-PLAN.md](AGENTIC-PLAN.md).

The goal is simple: give the agent the right context at the right time, not every document in every session.

## 1. What loads, and when

| Layer | File | When it reaches the agent |
| --- | --- | --- |
| Global rules | `.github/copilot-instructions.md` | Every request, in every runtime that reads repository instructions |
| Area rules | `.github/instructions/*.instructions.md` (12 files) | When the agent works on a file the area's `applyTo` matches |
| Focused manifest | `node harness/context/get-context.mjs ...` | When the agent or a person runs it; it prints links, not documents |
| Task prompts | `.github/prompts/*.prompt.md` | Only when someone runs them in VS Code's Local harness |
| Working memory | `.env.agent/checkpoints/<taskId>.json` | When a session resumes a task |

Runtime support, from official documentation checked on 2026-12-05:

- `.github/copilot-instructions.md` and `.github/instructions/**/*.instructions.md` are read by Copilot Chat in
  VS Code, the Copilot cloud agent and Copilot code review on GitHub.com
  ([support table](https://docs.github.com/en/copilot/reference/custom-instructions-support)). `applyTo` takes one
  or more comma-separated globs, relative to the repository root
  ([VS Code reference](https://code.visualstudio.com/docs/agents/reference/custom-instructions-reference)).
- Copilot CLI lists the instruction files it found with `copilot instruction list`.
- Prompt files use `agent:` in their front matter (`ask` or `agent` here). They run only in VS Code's Local harness,
  which VS Code says is deprecated; Copilot CLI does not read them. Moving them to skills is A5 work.
- Instructions guide the model; they do not enforce anything. Tests, hooks (A2) and the outer sandbox (A1) enforce.

Not verified yet: that each runtime actually loads the twelve area files (section 9).

## 2. Four kinds of memory

| Kind | What it holds | Files | Who changes it |
| --- | --- | --- | --- |
| **Semantic** | What is true about the system | `harness/invariants.json`, accepted ADRs in `docs/adr/`, `docs/ARCHITECTURE.md` | Owner-approved changes only |
| **Episodic** | What happened | `harness/context/bugs.json`, `docs/CHANGELOG.md`, `docs/STATUS.md`, evidence pages | Agent proposes, owner reviews |
| **Procedural** | How to work | Area files, `.github/prompts/`, runbooks in `docs/operate/` and `docs/harness/`, the checks in `harness/tiers.json` | Owner-approved (hook-protected) |
| **Working** | The current task | `.env.agent/checkpoints/<taskId>.json` (gitignored), `docs/harness/AGENTIC-HANDOFF.md` for this programme | The agent, during the task |

**Trust order.** When two sources disagree, the higher one wins:

1. `harness/invariants.json` and accepted ADRs.
2. The code and its tests.
3. Area instruction files.
4. Bug records and checkpoints.
5. Copilot Memory or anything else the runtime remembers.

A lower source never overrides a higher one. A checkpoint decision that touches an invariant is refused unless it
names an accepted ADR and the owner approved it. Copilot Memory may help, but it is never the source of
architectural truth; if it disagrees with the repository, the repository wins.

## 3. Ask for focused context

```powershell
node harness/context/get-context.mjs --paths src/reconciler/reconcile-person.ts
node harness/context/get-context.mjs --paths "infra/staged/**" --json
node harness/context/get-context.mjs --invariant SEC-02
node harness/context/get-context.mjs --checkpoint .env.agent/checkpoints/a4-context.json
node harness/context/get-context.mjs --validate
```

The manifest lists, each with the reason it was included: the instruction files to read, the invariants (statement
from the register, protecting tests for those the task touches directly), the ADRs (with status, supersession and
shared-number notes), past bugs, open risks, documents, procedures and checks (tier checks from the classifier and
the area's own `## Checks`). It ends with what it left out.

How it chooses (deterministic; no model, no vector index):

- An area whose `applyTo` matches a task path loads fully: its owned invariants, ADRs, bugs, risks, documents and
  checks.
- An area that only owns a requested invariant adds just its instruction file.
- An invariant comes in if a task file is its source or protecting test, if it is requested, or if a fully loaded
  area owns it. Its ADR sources come with it.
- A partly superseded or corrected ADR brings the newer ADR with it.
- A bug record comes in for its area, or when it affects an invariant the task touches.
- `docs/CHANGELOG.md`, `docs/STATUS.md` and `docs/UNKNOWNS.md` are never loaded; read them only when the task needs
  history.

Examples (2026-12-05, from the commands above; counts out of 12 areas, 37 ADRs, 18 bug records, 13 risks):

| Task | Loaded | Left out |
| --- | --- | --- |
| Budget enforcement: `--paths src/reconciler/reconcile-person.ts --invariant MON-05` | money area; 9 invariants (MON-05 directly); 6 ADRs, including 0038 marked "partly superseded by 0047" with 0047 and 0051; 3 bugs (P7-MON05-WARNING, P7-MON06-READ, DEV-9); risks K-4, REH-3, E2E-01; T3 checks and `run-mutants --area money` | 11 areas, 31 ADRs, 15 bugs, 10 risks |
| Gateway authorisation: `--paths infra/gateway/policy/claude-messages.template.xml --invariant SEC-02` | gateway area in full; resolver and staged area files only ("owns SEC-02"); 6 invariants; 9 ADRs (0009 for SEC-02, 0034 marked proposed); 8 bugs (P7 version and refusal gaps, GW-2, DG-3, DEV-3, GW-6); DEP-06 known gap | 9 areas, 28 ADRs, 10 bugs |
| Staged deployment: `--paths infra/staged/Staged.Resources.ps1` | staged area; 7 invariants; 9 ADRs; G-RESUME; LIVE-01, LIVE-02; Test-Staged checks and the manual live-lab check | 11 areas, 28 ADRs, 17 bugs |
| Admin UI: `--paths admin/ui-v3/pages/groups.tsx` | admin-ui area; 0 register invariants; 3 ADRs (0032, 0037, 0054); K-8; T1 checks | 11 areas, 34 ADRs, all 18 bugs |

`tests/harness-context.test.ts` asserts these results, including what must not appear.

## 4. Work-packet checkpoints (working memory)

A checkpoint lets a fresh session resume a task without the old chat. Keep it in
`.env.agent/checkpoints/<taskId>.json` (gitignored). The committed example is `harness/context/checkpoint.example.json`.

| Field | Content |
| --- | --- |
| `schemaVersion`, `taskId`, `title` | `1`; lower-case ID; one line |
| `baselineCommit`, `branch`, `updatedAt` | full 40-character SHA; branch; `YYYY-MM-DD` |
| `allowedPaths`, `tier`, `invariants` | repository-relative globs; `T0`–`T3`; register IDs |
| `acceptanceCriteria`, `completed`, `openIssues`, `nextActions` | short lines (at most 300 characters, 40 items) |
| `decisions` | `{decision, reason, approvedBy: owner or agent, adr?, invariants?}` |
| `evidence` | `{command, result, date}`; `result` starts with `PASS`, `FAIL`, `PARTIAL` or `NOT RUN` |

Refused: any other key (so no transcript, reasoning or free notes), credential-shaped text (the value is never
echoed), `allowedPaths` entries that are not plain globs under an existing top-level folder (or, for a glob starting
with a wildcard, one that matches a tracked file), unknown invariants, and a decision touching an invariant without
an accepted ADR and `approvedBy: "owner"`. A decision "touches" an invariant if its `invariants` list names it or
its own words do, in any common spelling (`sec-01`, `SEC.01`, `SYNC 01`, `SEC-001`). To resume:
`node harness/context/get-context.mjs --checkpoint <file>` prints next actions, open issues, decisions and evidence,
then the focused manifest for the checkpoint's paths and invariants.

## 5. Bug learning

`harness/context/bugs.json` holds one record per important confirmed failure: ID, title, area, kind, status, review,
observed, expected, root cause (or "not recorded"), invariants, release commit, source commits, fix files,
regression tests, limitations, evidence anchors (`{file, contains}`), eval task and promotion.

1. Find the evidence (STATUS, CHANGELOG, UNKNOWNS, ADR, test comment). Cite text that the file really contains.
2. Add the record with `review: "agent-proposed"`. Only the owner changes it to `owner-reviewed`.
3. Name the record in the area file's `## Past mistakes`; the guidance test requires it.
4. Promote it when no test would catch a repeat: add a scenario in `tests/scenarios/` (see
   [SCENARIOS.md](SCENARIOS.md)) or propose an eval task (owner approval; `harness/evals/**` is protected). Set
   `promotion` to `covered` when a regression test or eval task exists, `candidate` when one is worth adding.
5. Run `node harness/context/get-context.mjs --validate`.

Bug-bash fixes came from a private development history: their source commits (for example `f5cee9e`) are not in this
repository. Records cite the public release commit that contains the fix (for example `9faa1fc`).

## 6. ADR rules

- Use the next number after the highest file in `docs/adr/`. Never reuse a number.
- Status words: `proposed`, `accepted`; anything else counts as undecided. A line in an area file that cites a
  decision that is not accepted must say so.
- **0048 is shared** (K-3) by `0048-claude-code-setup-on-macos-and-linux` and
  `0048-request-checks-and-backend-refusals`. Neither is renamed: links, code comments, golden policy files and
  customer fixtures cite them. Each has a number note at the top. Cite 0048 with its file name.
- **Relations** (`supersedes`, `partlySupersedes`, `corrects`) are declared in `harness/context/index.json` with a
  quote from the ADR. An ADR whose status line mentions a supersession or correction must have one.
- **Unpublished numbers.** Code and documents cite 20 ADR numbers that are not in this repository (0002–0008,
  0010–0019, 0021, 0022, 0027). They are declared in `unpublishedAdrNumbers`; any other missing number fails a test.
- **Findings for the owner:** ADR-0034 is still "proposed" but is a register source for SEC-05, SEC-07 and DATA-01;
  ADR-0009 is "accepted, pending owner review"; ADR-0030 is undecided.

## 7. Checks

```powershell
node --test tests/harness-guidance.test.ts tests/harness-context.test.ts
node harness/context/get-context.mjs --validate
```

The guidance test checks the twelve areas and their exact globs, headings, supported front matter, no overlap,
coverage of the code roots, wording that would contradict a hard rule, ADR citations, bug learning, the global size
budget (no growth past the pre-A4 size) and the prompt key. The context test checks the index, bug and ADR
registers, broken copies, checkpoints and the four retrieval examples.

## 8. Limits

- Instructions are guidance, not enforcement.
- Retrieval matches paths and IDs. A task given only in words needs its paths named first.
- Area files repeat short invariant statements; tests check the IDs, not that the wording matches the register.
- Bug records are agent-proposed until the owner reviews them.
- The checkpoint checks catch invariant IDs, not intent. A decision can describe a rule without naming it, or name
  it with look-alike letters or non-ASCII digits, and pass. The owner reviews checkpoints that carry decisions. A
  short `allowedPaths` entry under a real folder can still hold a few words. Credential shapes outside the known
  patterns are not detected.

## 9. Owner checks (pending)

1. In Copilot CLI on the clean VM: `copilot instruction list` shows the twelve area files.
2. In VS Code Copilot Chat: edit one file per area and check that the response's references list that area file.
3. On GitHub: assign a small task to the cloud agent and check which instruction files it used.
4. Review the 18 bug records; set `review: "owner-reviewed"` on those you agree with.
5. Decide ADR-0034's status, and whether the unpublished ADRs should be published or their citations changed.
6. Decide whether Copilot Memory is on for this repository; it supplements the repository and never replaces it.
