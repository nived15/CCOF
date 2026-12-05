// Types for harness/context/*.mjs (the parts imported by tests).
export interface Area { file: string; applyTo: string[]; checks: string[]; headings: string[]; text: string }
export interface Adr { stem: string; number: string; file: string; title: string; status: "accepted" | "proposed" | "undecided"; pending: boolean; statusLine: string }
export interface AdrView extends Adr { supersededBy: string[]; partlySupersededBy: string[]; correctedBy: string[] }
export interface Component { id: string; name: string; instructions: string; docs: string[]; adrs: string[]; procedures: string[]; risks: string[]; area?: Area }
export interface Bug {
  id: string; title: string; component: string; kind: string; status: string; review: string; observed: string; expected: string;
  rootCause: string; invariants: string[]; releaseCommit: string | null; sourceCommits: string[]; fixFiles: string[];
  regressionTests: string[]; limitations: string; evidence: { file: string; contains: string }[]; evalTask: string | null; promotion: string;
}
export interface ContextIndex {
  components: Component[];
  adrRelations: { from: string; kind: string; to: string; evidence: { file: string; contains: string } }[];
  duplicateAdrNumbers: { number: string; files: string[]; reason: string; tests: Record<string, string[]> }[];
  unpublishedAdrNumbers: { numbers: string[]; reason: string };
  risks: { id: string; summary: string; status: string; evidence: { file: string; contains: string } }[];
  [key: string]: unknown;
}
export interface Context {
  root: string; register: { invariants: { id: string; statement: string; sources: string[]; protectedBy: string[] }[]; knownGaps: { id: string; reason: string }[] };
  index: ContextIndex; adrs: Adr[]; areas: Area[]; components: Component[]; tiers: unknown; bugs: Bug[];
  adrById: Map<string, AdrView>; files: string[];
}
export interface Manifest {
  query: { paths: string[]; invariants: string[] }; tier: string | null; unmatched: string[]; ambiguous: unknown[];
  instructions: { file: string; reasons: string[] }[]; components: { id: string; name: string; reasons: string[] }[];
  invariants: { id: string; statement: string; coverage: string; knownGap: string | null; focus: boolean; protectedBy: string[]; reasons: string[] }[];
  adrs: { stem: string; file: string; title: string; status: string; notes: string[]; reasons: string[] }[];
  bugs: { id: string; title: string; status: string; review: string; regressionTests: string[]; evalTask: string | null; reasons: string[] }[];
  risks: { id: string; summary: string; evidence: string; reasons: string[] }[];
  docs: { file: string; reasons: string[] }[]; procedures: { file: string; reasons: string[] }[];
  checks: { tier: string[]; area: { run: string; reasons: string[] }[]; manual: string[] };
  notLoaded: { areas: string; adrs: string; bugs: string; risks: string; history: string[] };
}
export declare const ROOT: string;
export declare const HISTORY_FILES: string[];
export declare function parseArea(rel: string, text: string): Area;
export declare function loadContext(root?: string): Context;
export declare function ownedInvariants(register: Context["register"], globs: string[]): string[];
export declare function retrieve(ctx: Context, query: { paths?: string[]; invariants?: string[] }): Manifest;
export declare function formatManifest(m: Manifest): string;
export declare function parseStatus(text: string): { status: string; pending: boolean; statusLine: string };
export declare function parseAdr(fileName: string, text: string): Adr | null;
export declare function readAdrs(root: string): Adr[];
export declare function adrView(adrs: Adr[], relations: ContextIndex["adrRelations"]): Map<string, AdrView>;
export declare function duplicateNumbers(adrs: Adr[]): { number: string; files: string[] }[];
export declare function adrProblems(adrs: Adr[], index: Partial<ContextIndex>, texts?: Record<string, string>): string[];
export declare function citedAdrNumbers(text: string): string[];
export declare function checkpointProblems(cp: unknown, context: { invariantIds: Set<string>; adrs: Map<string, { status: string }>; files?: string[] }): string[];
export declare const CHECKPOINT_DIR: string;
export declare function indexProblems(ctx: Context): string[];
export declare function areaProblems(areas: Area[], files: string[], options?: { maxChars?: number }): string[];
export declare function areaAdrProblems(areas: Area[], adrs: Adr[], index: Partial<ContextIndex>): string[];
export declare function bugCitationProblems(components: Component[], areas: Area[], bugs: Bug[]): string[];
export declare function run(argv: string[], root?: string): { code: number; text: string };
export declare function allProblems(ctx: Context): string[];
