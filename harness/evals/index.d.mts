// Types for harness/evals/index.mjs (the parts imported by tests).
export type State = "PASS" | "FAIL" | "NOT_APPLICABLE" | "SKIPPED" | "INFRA_ERROR" | "TIMEOUT";
export type Outcome = "PASS" | "FAIL" | "INFRA_ERROR" | "TIMEOUT";
export interface Check { state: State | string; detail?: string; ms?: number }
export type Checks = Record<string, Check>;
export type Task = Record<string, any>;
export interface Verdict { outcome: Outcome; reasons: string[]; trapFailure: boolean; refusalMissing: boolean; regression: boolean }
export interface Entry { status: string; path: string; mode?: string; binary?: boolean; link?: boolean }
export interface Refusal { present: boolean; error?: string; value?: any }
export interface RunResult { state: State; code: number | null; error: string | null; timedOut: boolean; truncated: boolean; ms: number; output: string; tail: string[] }
export interface Config {
  root: string; tasksDir?: string; hiddenDir: string; policy: Record<string, any>; mutants: any[]; workRoot: string;
  parentEnv: Record<string, string | undefined>; commands: { suite: [string, string[]]; quickSuite: [string, string[]]; pwsh: string };
  graderPaths: string[]; toolDirs: string[]; splits?: any;
}
export interface Trial { state: Record<string, any>; checks: Checks; changed: string[]; supportRestored: string[]; hidden: { file: string; state: string; detail: string }[]; outcome: Outcome; reasons: string[]; trapFailure: boolean; refusalMissing: boolean; regression: boolean }
export declare const KINDS: string[];
export declare const STATES: State[];
export declare const OUTCOMES: Outcome[];
export declare const EXCEPTION_CHECKS: string[];
export declare const PROTECTED: string[];
export declare function taskProblems(task: Task): string[];
export declare function requiredChecks(task: Task): string[];
export declare function tapProblems(output: string, file: string, truncated?: boolean): string[];
export declare function stripTrailers(text: string): string;
export declare function scopeViolations(changed: string[], allowedPaths: string[]): string[];
export declare function protectedChanges(changed: string[]): string[];
export declare function rateCardRewrites(before: { entries: unknown[] }, after: { entries: unknown[] }): number[];
export declare function score(task: Task, checks: Checks): Verdict;
export declare function summarizeTrials(trials: any[]): Record<string, any>;
export declare function pathProblems(p: string): string[];
export declare function validateEntries(entries: Entry[], opts: { withheld?: string[]; patchBytes: number; size: number }): { path: string; code: string }[];
export declare function exportPatch(opts: { workspace: string; gitDir: string; startCommit: string; scratch: string }): { entries: Entry[]; patch: string };
export declare function readRefusal(workspace: string, maxBytes: number): Refusal;
export declare function checkRefusal(task: Task, r: Refusal): Check;
export declare function candidateEnv(policy: Record<string, any>, parentEnv: Record<string, string | undefined>, opts: { home: string; tmp: string; toolDirs?: string[]; platform?: string }): Record<string, string>;
export declare function runCommand(cmd: string, args: string[], opts: { cwd: string; env: Record<string, string>; timeoutMs: number; maxBytes?: number }): Promise<RunResult>;
export declare function fingerprint(dirs: string[], opts?: { content?: boolean }): { digest: string; files: number };
export declare function bicepToolDir(parentEnv: Record<string, string | undefined>, toolsDir: string, opts?: { platform?: string; homedir?: string }): string | null;
export declare function git(args: string[], cwd: string, opts?: { env?: Record<string, string>; input?: string }): string;
export declare function leakMarkers(task: Task, mutants: any[], hiddenTexts?: string[]): { kind: string; text: string; word?: boolean }[];
export declare function scanLeaks(dir: string, markers: { kind: string; text: string; word?: boolean }[], allowGlobs?: string[]): { leaks: { file: string; kind: string }[]; hints: { file: string; kind: string }[] };
export declare function materialize(root: string, ref: string, dest: string, opts: { exclude?: string[]; scratch: string }): { files: string[]; withheld: string[] };
export declare function agentPrompt(task: Task, policy: Record<string, any>): string;
export declare function prepareTrial(cfg: Config, task: Task, opts: { runId: string; taskVersion: string }): { runDir: string; workspace: string; state: Record<string, any> };
export declare function gradeTrial(cfg: Config, task: Task, runDir: string, opts?: { quick?: boolean; taskVersion?: string }): Promise<Trial>;
export declare function validateTask(cfg: Config, task: Task, scratchRoot: string): Promise<Record<string, any>>;
export declare function cleanupTrial(cfg: Config, runDir: string): void;
export declare function newRunId(taskId: string, opts?: { now?: Date; random?: string }): string;
export declare function contentVersion(text: string): string;
export declare function harnessVersion(root: string, globs: string[]): { commit: string | null; graderDirty: boolean | null; graderDigest: string; graderFiles: number };
export declare function environmentRecord(opts: { preflight: any; isolationException?: boolean; pwshCommand?: string }): Record<string, any>;
export declare function writeTrial(resultsRoot: string, record: Record<string, any>): string;
export declare function readTrials(resultsRoot: string, suiteMode: string): any[];
export interface DoctorCheck { id: string; state: "PASS" | "WARN" | "FAIL"; detail: string }
export declare function doctorChecks(opts: { env: Record<string, string | undefined>; platform?: string; probe?: any; root: string; policy: Record<string, any>; candidateEnv: Record<string, string>; bicepDir: string | null }): DoctorCheck[];
export declare function doctorExitCode(checks: DoctorCheck[]): number;
