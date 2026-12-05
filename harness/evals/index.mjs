// The eval controller's testable surface (agentic A3). Tests import from here; types are in index.d.mts.
export { EXCEPTION_CHECKS, KINDS, OUTCOMES, PROTECTED, STATES, protectedChanges, rateCardRewrites, requiredChecks, scopeViolations, score, stripTrailers, summarizeTrials, tapProblems, taskProblems } from "./eval-lib.mjs";
export { checkRefusal, exportPatch, pathProblems, readRefusal, validateEntries } from "./patch.mjs";
export { bicepToolDir, candidateEnv, fingerprint, runCommand } from "./sandbox.mjs";
export { git, leakMarkers, materialize, scanLeaks } from "./snapshot.mjs";
export { agentPrompt, cleanupTrial, gradeTrial, prepareTrial, validateTask } from "./grader.mjs";
export { contentVersion, environmentRecord, harnessVersion, newRunId, readTrials, writeTrial } from "./results.mjs";
export { doctorChecks, doctorExitCode } from "./doctor.mjs";
