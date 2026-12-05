// Types for harness/hooks/index.mjs (the parts imported by tests).
export type Decision = "allow" | "ask" | "deny";
export interface Verdict { decision: Decision; reasonCode: string; checks?: string[]; category?: string }
export interface Policy {
  protectedPaths: string[]; escalatePaths: string[]; generatedPaths: string[]; customerDataPaths: string[]; agentReadablePaths: string[];
  credentialHomePaths: string[]; credentialAppDataPaths: Record<string, string[]>; copilotWritablePaths: string[];
  operatorScriptGlobs: string[]; testScriptGlobs: string[]; docsHosts: string[]; deniedHosts: string[]; [key: string]: unknown;
}
export interface Task {
  schemaVersion: 1; taskId: string; phase: string; baselineCommit: string; approvedBy: string; approvedAt: string; writePaths: string[];
  approvedProtectedPaths: string[]; shell: "allowlist" | "sandbox-attested"; network: "none" | "docs"; git: string[]; goldenUpdate: boolean;
  isolationException?: { approvedBy: string; reason: string; date: string };
}
export interface PathFs { lstat(p: string): { isSymbolicLink(): boolean }; stat(p: string): { isFile(): boolean; nlink: number }; realpath(p: string): string }
export interface Context {
  workspace: string; cwd: string; homes: string[]; env: Record<string, string | undefined>; platform: string; copilotHome: string | null;
  fs?: PathFs; policy: Policy; task: Task | null; taskState?: string; isolation: { ok: boolean; result?: string; exception?: boolean };
}
export interface Deps {
  workspace: string; env: Record<string, string | undefined>; homes: string[]; platform: string; copilotHome: string | null; fs: PathFs; policy: Policy;
  loadTask(): { ok: boolean; state: string; task: Task | null; problems: string[] };
  inspect(): { result: string };
  git(args: string[]): { status: number | null; stdout: string };
  now(): Date;
}
export declare const REASONS: Record<string, string>;
export declare const PLACEHOLDER: string;
export declare const TASK_FILE: string;
export declare const TRACE_DIR: string;
export declare const RUNTIME: string;
export declare const EVENTS: string[];
export declare const DEFAULT_GIT: string[];
export declare const TOOLS: Record<string, string>;
export declare function allow(code?: string, extra?: object): Verdict;
export declare function ask(code: string, extra?: object): Verdict;
export declare function deny(code: string, extra?: object): Verdict;
export declare function combine(ds: Verdict[]): Verdict;
export declare function message(code: string): string;
export declare function matchesGlob(rel: string, globs: string[], win: boolean): boolean;
export declare function resolvePath(raw: string, ctx: Context): { abs?: string; real?: string; inside?: boolean; rel?: string | null; ads?: boolean; link?: boolean; hardlink?: boolean; unresolved?: boolean; unknown?: string; provider?: string };
export declare function classifyPath(raw: string, mode: "read" | "write", ctx: Context, policy: Policy, task: Task | null): Verdict;
export declare function parseShell(text: string, dialect?: string): { ok: boolean; error?: string; commands?: { words: { text: string; quoted: boolean; dynamic: boolean }[]; redirects: { op: string; target: { text: string } | null }[]; assignments: { name: string; value: string }[]; call: boolean }[]; nested?: string[]; heredoc?: boolean };
export declare function evaluateShell(text: string, dialect: string, ctx: Context): Verdict;
export declare function isApplyFlag(word: string): boolean;
export declare function urlHosts(text: string): string[];
export declare function validateTask(task: unknown): { ok: boolean; problems: string[]; task: Task | null };
export declare function loadTask(workspace: string): { ok: boolean; state: string; problems: string[]; task: Task | null };
export declare function evaluateToolCall(call: { toolName: unknown; toolArgs: unknown }, ctx: Context): Verdict;
export declare function parseArgs(raw: unknown): { ok: boolean; args?: Record<string, unknown> };
export declare function patchPaths(text: string): string[];
export declare function toolCategory(name: string): string;
export declare function buildContext(deps: Deps, cwd?: string): Context;
export declare function contextText(state: object): string;
export declare function defaultDeps(): Deps;
export declare function handleEvent(event: string, raw: string | null, deps: Deps): Promise<string>;
export declare function readStdin(stream: NodeJS.ReadableStream, timeoutMs: number): Promise<string | null>;
export declare function readTrace(workspace: string, key: string): Record<string, unknown>[];
export declare function safeRecord(input: Record<string, unknown>): Record<string, unknown>;
export declare function sessionKey(id: string | null): string;
export declare function traceFiles(workspace: string, key: string): { dir: string; log: string; id: string };
