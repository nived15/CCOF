// One import point for the hook modules (used by tests and by the documentation's examples).
export { allow, ask, combine, deny, message, REASONS } from "./policy/decision.mjs";
export { classifyPath, matchesGlob, resolvePath } from "./policy/path-policy.mjs";
export { parseShell, PLACEHOLDER } from "./policy/shell-parse.mjs";
export { evaluateShell, isApplyFlag, urlHosts } from "./policy/shell-rules.mjs";
export { DEFAULT_GIT, loadTask, TASK_FILE, validateTask } from "./policy/task-context.mjs";
export { evaluateToolCall, parseArgs, patchPaths, toolCategory, TOOLS } from "./policy/tool-policy.mjs";
export { buildContext, contextText, defaultDeps, EVENTS, handleEvent, readStdin, RUNTIME } from "./adapter-copilot.mjs";
export { readTrace, safeRecord, sessionKey, TRACE_DIR, traceFiles } from "./trace.mjs";
