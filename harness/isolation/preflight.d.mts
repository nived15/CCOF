// Types for harness/isolation/preflight.mjs (the parts imported by tests).
export type Level = "unsafe" | "unknown";
export interface Finding {
  level: Level;
  kind: "variable" | "flag" | "path";
  name: string;
  category: string;
  reason: string;
}
export interface Report {
  result: "clean" | "unsafe" | "unknown";
  exitCode: number;
  counts: { unsafe: number; unknown: number };
  findings: Finding[];
  note: string;
}
export interface PreflightFs {
  lstat(path: string): { isDirectory(): boolean };
  readdir(path: string): string[];
}
export interface InspectOptions {
  env?: Record<string, string | undefined>;
  platform?: string;
  fs?: PreflightFs;
}
export declare const EXIT: { clean: 0; unsafe: 1; unknown: 2; usage: 3 };
export declare const NOTE: string;
export declare const CREDENTIAL_VARIABLES: Record<string, string[]>;
export declare const LIVE_FLAGS: string[];
export declare const CREDENTIAL_PATHS: Record<string, { category: string; rel: string; kind: "file" | "dir" }[]>;
export declare function inspectEnvironment(options?: InspectOptions): Report;
export declare function formatText(report: Report): string;
export declare function main(argv: string[], options?: InspectOptions & { out?: (s: string) => void; err?: (s: string) => void }): number;
