# ADR-0061: Context engineering and project memory for agents

Status: accepted, 2026-12-05 (merged to `main` by the owner at `40d28fd`). Runtime loading of the area files is still to be verified (CONTEXT.md section 9). Phase: agentic A4
(`docs/harness/AGENTIC-PLAN.md`). Runtime effect on Copilot sessions is still to be measured (A7, A8).

## Problem

An agent working on CCOF needs the right rules for the files it touches, and nothing else. Before A4:

- Area guidance covered only gateway, money, staged and docs. Nothing covered the resolver (SEC-01 to SEC-03), sync
  (SYNC-01 to SYNC-04), shared contracts, the admin API and UI, the developer client (CLI-01), analytics (DATA-02) or
  the harness (finding F-12).
- There was no way to ask "what applies to this change?" short of reading `docs/` (about 1 MB with `STATUS.md`,
  `CHANGELOG.md` and `UNKNOWNS.md`). History, decisions and known bugs were spread across those pages.
- ADR status lines used many formats; two ADRs share 0048 (K-3); 19 more ADR numbers are cited in code and documents
  but are not in this repository (found in A4). ADR-0034, a source of SEC-05, SEC-07 and DATA-01 in the register,
  still says "proposed".
- A task could not be resumed in a fresh session without the old chat.
- Replay eval prompts carried commit trailers (F-10). Prompt files used the older `mode:` key.

## Decision

1. **Areas.** Twelve path-scoped files in `.github/instructions/` with the same seven headings: Purpose, Invariants,
   Key files, Decisions, Past mistakes, Checks, Do not. `applyTo` globs do not overlap, and every file under the code
   roots has exactly one area. The four existing files were restructured; no rule was removed.
2. **Global instructions** keep identity, hard rules, invariants, tiers, commands, the programme pointer and the
   working procedure, plus a short "Find the right context" section. They may not grow past their pre-A4 size.
3. **Context index** `harness/context/index.json` links each area to documents, ADRs, procedures and open risks. It
   copies nothing that another file owns: paths come from the area's `applyTo`, checks from its `## Checks` block,
   invariants and protecting tests from `harness/invariants.json`, tiers from `harness/tiers.json` through
   `harness/classify-change.mjs`, ADR status from the ADR file.
4. **Retrieval** `node harness/context/get-context.mjs --paths <files> | --invariant <ID> | --checkpoint <file>`
   prints a manifest of links, each with a reason, and counts what it left out. It is deterministic: no model, no
   vector index, no network.
5. **Memory types** (`docs/harness/CONTEXT.md`): semantic (register, accepted ADRs, architecture), episodic
   (`harness/context/bugs.json`, changelog, evidence), procedural (area files, prompts, runbooks, checks), working
   (checkpoints). **Trust order:** register and accepted ADRs, then code and tests, then area files, then bug records
   and checkpoints, then Copilot Memory. A lower source never overrides a higher one.
6. **Checkpoints** are strict JSON in `.env.agent/checkpoints/` (gitignored, owner decision), validated by
   `harness/context/checkpoint.mjs`: unknown keys refused (no transcript or reasoning), short text, no credential
   shapes, evidence must start with PASS, FAIL, PARTIAL or NOT RUN, and a decision that touches an invariant needs an
   accepted ADR and `approvedBy: "owner"`. `harness/context/checkpoint.example.json` is the committed example.
7. **Bug records** use one format (observed, expected, root cause, invariants, fix, regression tests, limitations,
   evidence anchors, eval task, promotion). Every record starts as `agent-proposed`; only the owner sets
   `owner-reviewed`. Each area's "Past mistakes" names its records.
8. **ADR rules.** Numbers are unique except the declared 0048 pair. Both 0048 files keep their names (links, code
   comments, golden policy files and customer fixtures cite them); each now has a one-line number note, and new
   citations of 0048 must name the file. Cited numbers that are not in the repository are declared in
   `unpublishedAdrNumbers`; any other missing number fails a test. A decision that is not accepted must say so where
   an area file cites it. Relations (supersedes, partly supersedes, corrects) are declared with an evidence quote.
9. **Prompt files** use `agent:` (VS Code prompt-file reference, checked 2026-12-05). Copilot CLI does not read
   prompt files and VS Code's Local harness, which runs them, is deprecated; moving them to skills is A5 work.
10. **Replay prompts** drop known commit trailers when the agent's prompt is built (`stripTrailers`); task files are
   unchanged, so the bank stays as validated.

## Alternatives

| Alternative | Why not |
| --- | --- |
| Put more into `.github/copilot-instructions.md` | Loaded on every request; history and area detail are noise for most tasks. |
| Vector database or embedding search | No measured need; not deterministic; a new dependency and service. Paths and IDs already identify what applies. |
| One index that also holds invariants, tiers and checks | Competing sources of truth; they would drift. |
| Renumber one ADR-0048 | Breaks links in docs, code comments, `tests/golden/policy/` and customer fixtures; rewrites history. |
| Commit checkpoints to `docs/harness/` | Owner chose local storage; working memory is per task and machine. |
| Rely on Copilot Memory | Not reviewable in the repository and not the source of architectural truth. |
| Strip trailers in the task files | Changes the validated bank. |

## Trade-offs

- Area files repeat short invariant statements from the register. The guidance test checks every ID exists and is
  named by its area, but not that the wording matches.
- The retrieval rules are simple path and ID matching. A task described only in words still needs a human or agent
  to name the paths first.
- Bug records cite source commits from the private history that are not in this repository; only release commits
  can be checked.
- Checkpoint checks find invariant IDs in any common spelling, not intent: a paraphrase or look-alike letters pass.
  The owner reviews checkpoint decisions.
- The size budget is a repository choice (no growth), not a GitHub limit.

## Independent review

A code-review agent reviewed the commit in three rounds (all findings reproduced before fixing; each fix test-first):

| Round | Finding | Fix |
| --- | --- | --- |
| 1 | `allowedPaths` skipped the length and credential checks and was printed back | Glob characters only, 200 characters |
| 1 | The invariant-override rule ran only when `invariants` was listed | Decision text is scanned for register IDs |
| 1 | The resolver area file said SEC-03 has only two categories; the code passes three codes through | Wording fixed; a test reads `PASSED_THROUGH` from the code |
| 1 | The hard-rules test did not pin rules 3, 6 and 7 | Key phrases of all nine rules pinned |
| 2 | JWT and `ghp_` shapes fit the glob characters; prose could pose as a path | Credential shapes, 80-character segments, existing top-level folder |
| 2 | Lower case, Unicode dashes and spaces hid invariant IDs | Normalised matching |
| 3 | Ordinary words ("metadata 2") were flagged; punctuation and invisible characters hid IDs; `**/*.bicep` was refused | Real prefixes at a word boundary, two digits after spaces, wider separators, format characters removed; wildcard-first globs must match a tracked file |

## Verification

- `tests/harness-guidance.test.ts`: twelve areas and their exact globs; headings; supported front matter and globs;
  no overlap; coverage of the code roots; hard-rule wording; ADR citations; bug learning; global budget; prompt key.
  Negative cases with synthetic area files.
- `tests/harness-context.test.ts`: the real index, bug register and ADR register are valid; broken copies (bad
  paths, unknown invariant, new duplicate number, missing ADR, undeclared supersession, missing evidence) are
  refused; checkpoint format; deterministic retrieval for four representative tasks.
- `tests/harness-evals-units.test.ts`: trailers are dropped from every bank prompt.
- Not verified: whether Copilot loads the new area files in VS Code, Copilot CLI and the cloud agent, and whether
  the context improves results. Owner checks are in `docs/harness/CONTEXT.md`; measurement is A7 and A8.
