// Types for harness/agents/*.mjs (the parts imported by tests).
export interface Role { id: string; file: string; kind: string; writes: boolean; tools: string[]; start: string; shell?: string }
export interface Registry {
  toolAliases: Record<string, string[]>; portableFields: string[]; skillFields: string[]; maxBodyChars: number;
  limits: { maxAttempts: number; maxSameFailure: number; maxParallelReadOnly: number; maxFindings: number; maxText: number; maxListItems: number };
  roles: Role[]; runtimes: Record<string, { fields: string[]; tools: string[]; handoffs: boolean; subagentAllowList: boolean; [k: string]: unknown }>;
}
export interface Stop { id: string; reason: string }
export interface Plan {
  tier: string | null; invariants: string[]; specialists: { role: string; reasons: string[] }[]; skipped: string[];
  stages: { id: string; roles?: string[]; parallel?: string[]; human?: boolean; reason?: string; deterministic?: string }[]; stops: Stop[];
}
export interface Ctx { registry: Registry; register: any; invariantIds: Set<string>; tiers: any; files: string[]; root: string }
export declare const READ_ONLY_FORBIDDEN: string[];
export declare const STOP_RULES: { id: string; globs: string[]; reason: string }[];
export declare const OUTCOMES: string[];
export declare const SEVERITIES: string[];
export declare const REVIEW_VERDICTS: string[];
export declare function loadRegistry(root?: string): Registry;
export declare function splitFrontMatter(text: string): { fields: Record<string, any> | null; body: string };
export declare function normalizeTools(value: unknown, aliases: Record<string, string[]>): { all: boolean; tools: string[]; unknown: string[]; namespaced: string[] };
export declare function missingPaths(text: string, root?: string): string[];
export declare function profileProblems(rel: string, text: string, registry: Registry, root?: string): string[];
export declare function skillProblems(rel: string, text: string, registry: Registry, root?: string): string[];
export declare function directoryProblems(root: string, registry: Registry): string[];
export declare function unsupportedIn(fields: Record<string, any>, registry: Registry, runtime: string): string[];
export declare function stopConditions(input: { files?: string[]; invariants?: string[]; text?: string; kind?: string; tier?: string | null }): Stop[];
export declare function route(classification: any, options?: { text?: string; kind?: string }): Plan;
export declare function packetProblems(packet: unknown, ctx: { registry: Registry; invariantIds: Set<string>; files?: string[] }): string[];
export declare function returnProblems(ret: unknown, packet: any, ctx: { registry: Registry; invariantIds: Set<string>; root: string }): string[];
export declare function taskFromPacket(packet: any, approval: any): Record<string, unknown>;
export declare function globsOverlap(a: string, b: string, files?: string[]): boolean;
export declare function scopeConflicts(packets: any[], registry: Registry, files?: string[]): string[];
export declare function nextAction(history: { attempt: number; checks: { id: string; state: string; signature?: string }[] }[], limits: Registry["limits"]): { action: string; reason: string; feedback: string[] };
export declare function contextFor(root: string): Ctx;
export declare function draftPackets(ctx: Ctx, input: { task: string; objective: string; paths: string[]; baselineCommit: string }): any[];
export declare function checkExamples(ctx: Ctx): string[];
export declare function run(argv: string[], root?: string): { code: number; text: string };
