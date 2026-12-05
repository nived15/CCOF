// Types for harness/evals/eval-lib.mjs.
import type { Checks, Task, Verdict } from "./index.mjs";
export declare const KINDS: string[];
export declare const HIDDEN_FROM: string[];
export declare const PROTECTED: string[];
export declare const STATES: string[];
export declare const OUTCOMES: string[];
export declare const EXCEPTION_CHECKS: string[];
export declare function requiredChecks(task: Task): string[];
export declare function tapProblems(output: string, file: string, truncated?: boolean): string[];
export declare function stripTrailers(text: string): string;
export declare function taskProblems(task: Record<string, unknown>): string[];
export declare function scopeViolations(changed: string[], allowedPaths: string[]): string[];
export declare function protectedChanges(changed: string[]): string[];
export declare function rateCardRewrites(before: { entries: unknown[] }, after: { entries: unknown[] }): number[];
export declare function score(task: Task, checks: Checks): Verdict;
export declare function summarizeTrials(trials: any[]): Record<string, any>;
