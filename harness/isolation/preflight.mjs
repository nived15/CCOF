#!/usr/bin/env node
// Offline isolation preflight (agentic phase A1, ADR-0058, docs/harness/ISOLATION.md).
//
//   node harness/isolation/preflight.mjs          # text report
//   node harness/isolation/preflight.mjs --json   # JSON report
//
// It looks for common signs that this environment can act as a cloud, GitHub or model identity, or would run live
// CCOF tests. It reads environment variable NAMES only (never a credential value) and checks whether known
// credential paths exist (lstat, and readdir for folders: entries counted, never printed). It never opens a file.
// Output names only variables and paths relative to a named base such as ~ or $AZURE_CONFIG_DIR.
//
// Exit codes: 0 clean, 1 unsafe (something found), 2 unknown (a path could not be inspected), 3 usage error.
// Unsafe wins over unknown. A clean result is not proof of isolation: see NOTE.

import { lstatSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const EXIT = Object.freeze({ clean: 0, unsafe: 1, unknown: 2, usage: 3 });

export const NOTE =
  "This is a diagnostic, not a sandbox. It checks common variable names and credential paths only. It cannot " +
  "prove isolation: it cannot see OS keychains, browser sign-ins, network reach (including the Azure instance " +
  "metadata endpoint), other users' files or credentials under unusual names. See docs/harness/ISOLATION.md.";

// Variable names whose presence means a credential or identity is reachable. Values are never read.
export const CREDENTIAL_VARIABLES = Object.freeze({
  "azure-credential": [
    "AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "AZURE_TENANT_ID", "AZURE_SUBSCRIPTION_ID", "AZURE_CLIENT_CERTIFICATE_PATH",
    "AZURE_CLIENT_CERTIFICATE_PASSWORD", "AZURE_FEDERATED_TOKEN_FILE", "AZURE_USERNAME", "AZURE_PASSWORD",
    "AZURE_ACCESS_TOKEN", "ARM_CLIENT_ID", "ARM_CLIENT_SECRET", "ARM_CLIENT_CERTIFICATE_PATH", "ARM_TENANT_ID",
    "ARM_SUBSCRIPTION_ID", "ARM_USE_MSI", "ARM_USE_OIDC", "ARM_OIDC_TOKEN", "AZURE_DEVOPS_EXT_PAT",
    "AZURE_STORAGE_CONNECTION_STRING", "AZURE_STORAGE_KEY", "AZURE_STORAGE_SAS_TOKEN",
  ],
  "managed-identity": [
    "IDENTITY_ENDPOINT", "IDENTITY_HEADER", "IDENTITY_SERVER_THUMBPRINT", "MSI_ENDPOINT", "MSI_SECRET", "IMDS_ENDPOINT",
    "AZURE_AUTHORITY_HOST", "AZURE_POD_IDENTITY_AUTHORITY_HOST",
  ],
  "github-oidc": ["ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"],
  "github-token": ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "COPILOT_GITHUB_TOKEN"],
  "aws": [
    "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "AWS_PROFILE", "AWS_ROLE_ARN",
    "AWS_WEB_IDENTITY_TOKEN_FILE", "AWS_CONTAINER_CREDENTIALS_FULL_URI", "AWS_CONTAINER_CREDENTIALS_RELATIVE_URI",
    "AWS_CONTAINER_AUTHORIZATION_TOKEN",
  ],
  "google-cloud": [
    "GOOGLE_APPLICATION_CREDENTIALS", "GOOGLE_CREDENTIALS", "GOOGLE_OAUTH_ACCESS_TOKEN", "CLOUDSDK_AUTH_ACCESS_TOKEN_FILE",
    "CLOUDSDK_AUTH_CREDENTIAL_FILE_OVERRIDE",
  ],
  "model-api": [
    "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "CLAUDE_CODE_OAUTH_TOKEN", "ANTHROPIC_FOUNDRY_API_KEY",
    "ANTHROPIC_FOUNDRY_AUTH_TOKEN", "OPENAI_API_KEY", "AZURE_OPENAI_API_KEY",
  ],
  "ccof-client": ["CCOF_TOKEN_HELPER", "CCOF_CONFIG_FILE"],
  "ssh-agent": ["SSH_AUTH_SOCK"],
  "kubernetes": ["KUBECONFIG"],
});

// Flags that turn on live, paid or golden-rewriting behaviour. Their values are read: they are not secrets.
export const LIVE_FLAGS = Object.freeze(["CCOF_LIVE_TESTS", "CCOF_LIVE_SMOKE", "CCOF_UPDATE_GOLDEN"]);
const OFF = new Set(["", "0", "false", "no", "off"]);

const AZ_CLI_FILES = [
  ["azure-cli-token", "msal_token_cache.json"], ["azure-cli-token", "msal_token_cache.bin"],
  ["azure-cli-token", "service_principal_entries.json"], ["azure-cli-token", "service_principal_entries.bin"],
  ["azure-cli-token", "accessTokens.json"], ["azure-cli-account", "azureProfile.json"],
];

// Known credential paths, by base folder. kind "dir" counts only when the folder has at least one entry.
export const CREDENTIAL_PATHS = Object.freeze({
  home: [
    ...AZ_CLI_FILES.map(([category, file]) => ({ category, rel: `.azure/${file}`, kind: "file" })),
    { category: "azure-powershell", rel: ".Azure/AzureRmContext.json", kind: "file" },
    { category: "azure-powershell", rel: ".Azure/TokenCache.dat", kind: "file" },
    { category: "azure-identity-cache", rel: ".IdentityService/msal.cache", kind: "file" },
    { category: "aws", rel: ".aws/credentials", kind: "file" },
    { category: "aws", rel: ".aws/sso/cache", kind: "dir" },
    { category: "google-cloud", rel: ".config/gcloud/application_default_credentials.json", kind: "file" },
    { category: "google-cloud", rel: ".config/gcloud/credentials.db", kind: "file" },
    { category: "kubernetes", rel: ".kube/config", kind: "file" },
    { category: "container-registry", rel: ".docker/config.json", kind: "file" },
    ...["id_rsa", "id_ecdsa", "id_ed25519", "id_dsa"].map((key) => ({ category: "ssh-key", rel: `.ssh/${key}`, kind: "file" })),
  ],
  xdgConfig: [
    { category: "github-cli", rel: "gh/hosts.yml", kind: "file" },
    { category: "ccof-client", rel: "ClaudeGateway/az", kind: "dir" },
    { category: "ccof-client", rel: "ClaudeGateway/cache", kind: "dir" },
  ],
  azureConfigDir: AZ_CLI_FILES.map(([category, file]) => ({ category, rel: file, kind: "file" })),
  localAppData: [
    { category: "azure-identity-cache", rel: ".IdentityService/msal.cache", kind: "file" },
    { category: "ccof-client", rel: "ClaudeGateway/az", kind: "dir" },
    { category: "ccof-client", rel: "ClaudeGateway/cache", kind: "dir" },
  ],
  appData: [
    { category: "github-cli", rel: "GitHub CLI/hosts.yml", kind: "file" },
    { category: "google-cloud", rel: "gcloud/application_default_credentials.json", kind: "file" },
    { category: "google-cloud", rel: "gcloud/credentials.db", kind: "file" },
  ],
});

const ABSENT = new Set(["ENOENT", "ENOTDIR"]);
const errorCode = (error) => (typeof error?.code === "string" && /^[A-Z0-9_]+$/.test(error.code) ? error.code : "ERROR");

// Environment names are matched without regard to case, and every differently cased twin is kept, so one twin cannot
// hide another. Only names are read here.
function nameIndex(env) {
  const index = new Map();
  for (const name of Object.keys(env)) {
    const key = name.toUpperCase();
    index.set(key, [...(index.get(key) ?? []), name]);
  }
  return index;
}

// Path-valued variables (not secrets). Windows matches names without regard to case; elsewhere only the exact name
// counts, as the tools that read it do. Only absolute values are used.
function absoluteValues(env, index, name, platform) {
  const names = platform === "win32" ? (index.get(name) ?? []) : (Object.hasOwn(env, name) ? [name] : []);
  return names.map((n) => env[n]).filter((v) => typeof v === "string" && v.length > 0 && path.isAbsolute(v));
}

function bases(env, index, platform, findings) {
  const homes = [...new Set([...absoluteValues(env, index, "HOME", platform), ...(platform === "win32" ? absoluteValues(env, index, "USERPROFILE", platform) : [])])];
  if (homes.length === 0) {
    findings.push({ level: "unknown", kind: "path", name: "~", category: "home", reason: "home folder not set, so credential caches cannot be inspected" });
  }
  const result = homes.map((dir) => ({ key: "home", label: "~", dir }));
  const xdg = absoluteValues(env, index, "XDG_CONFIG_HOME", platform);
  if (xdg.length > 0) result.push(...xdg.map((dir) => ({ key: "xdgConfig", label: "$XDG_CONFIG_HOME", dir })));
  else result.push(...homes.map((home) => ({ key: "xdgConfig", label: "~/.config", dir: path.join(home, ".config") })));
  const optional = [["azureConfigDir", "AZURE_CONFIG_DIR", "$AZURE_CONFIG_DIR"], ["localAppData", "LOCALAPPDATA", "%LOCALAPPDATA%"], ["appData", "APPDATA", "%APPDATA%"]];
  for (const [key, variable, label] of optional) {
    for (const dir of new Set(absoluteValues(env, index, variable, platform))) result.push({ key, label, dir });
  }
  return result;
}

// A base folder must itself be inspectable. A missing optional base is fine; a missing home folder, a base that is not
// a folder, or one that cannot be read is unknown.
function inspectableBase(base, fs, findings) {
  try {
    if (fs.lstat(base.dir).isDirectory()) return true;
    findings.push({ level: "unknown", kind: "path", name: base.label, category: "base", reason: "not a folder, so it cannot be inspected" });
  } catch (error) {
    if (!ABSENT.has(errorCode(error))) findings.push({ level: "unknown", kind: "path", name: base.label, category: "base", reason: `cannot inspect (${errorCode(error)})` });
    else if (base.key === "home") findings.push({ level: "unknown", kind: "path", name: base.label, category: "home", reason: "home folder does not exist, so credential caches cannot be inspected" });
  }
  return false;
}

// One finding for this credential path, or null when it is absent or an empty real folder. Anything else that exists
// there (a file, or a link or junction to somewhere else) counts as present.
function inspectPath(base, entry, fs) {
  const name = `${base.label}/${entry.rel}`;
  const full = path.join(base.dir, ...entry.rel.split("/"));
  try {
    const stat = fs.lstat(full);
    if (entry.kind === "dir" && stat.isDirectory() && fs.readdir(full).length === 0) return null;
    return { level: "unsafe", kind: "path", name, category: entry.category, reason: "credential cache or key present" };
  } catch (error) {
    if (ABSENT.has(errorCode(error))) return null;
    return { level: "unknown", kind: "path", name, category: entry.category, reason: `cannot inspect (${errorCode(error)})` };
  }
}

const defaultFs = { lstat: (p) => lstatSync(p), readdir: (p) => readdirSync(p) };

// The whole check. The environment, platform and file system are passed in so tests can use synthetic ones.
export function inspectEnvironment({ env = process.env, platform = process.platform, fs = defaultFs } = {}) {
  const findings = [];
  const index = nameIndex(env);
  for (const [category, names] of Object.entries(CREDENTIAL_VARIABLES)) {
    for (const name of names) {
      for (const actual of index.get(name) ?? []) findings.push({ level: "unsafe", kind: "variable", name: actual, category, reason: "credential or identity variable is set" });
    }
  }
  for (const flag of LIVE_FLAGS) {
    for (const actual of index.get(flag) ?? []) {
      if (!OFF.has(String(env[actual]).trim().toLowerCase())) {
        findings.push({ level: "unsafe", kind: "flag", name: actual, category: "live-flag", reason: "must be 0 or unset in an agent environment" });
      }
    }
  }
  const seen = new Set();
  for (const base of bases(env, index, platform, findings)) {
    if (!inspectableBase(base, fs, findings)) continue;
    for (const entry of CREDENTIAL_PATHS[base.key]) {
      const finding = inspectPath(base, entry, fs);
      // HOME and USERPROFILE can both report the same relative path; keep one line for it.
      if (finding && !seen.has(`${finding.level}:${finding.name}`)) {
        seen.add(`${finding.level}:${finding.name}`);
        findings.push(finding);
      }
    }
  }
  const unsafe = findings.filter((f) => f.level === "unsafe").length;
  const unknown = findings.filter((f) => f.level === "unknown").length;
  const result = unsafe > 0 ? "unsafe" : unknown > 0 ? "unknown" : "clean";
  return { result, exitCode: EXIT[result], counts: { unsafe, unknown }, findings, note: NOTE };
}

export function formatText(report) {
  const lines = ["CCOF isolation preflight (offline diagnostic)"];
  if (report.findings.length === 0) lines.push("  No known credential variable, credential path or live flag found.");
  for (const f of report.findings) lines.push(`  ${f.level.toUpperCase().padEnd(7)} ${f.kind.padEnd(8)} ${f.name}  [${f.category}] ${f.reason}`);
  lines.push(`Result: ${report.result.toUpperCase()} (${report.counts.unsafe} unsafe, ${report.counts.unknown} unknown). Exit ${report.exitCode}.`);
  lines.push(`Note: ${report.note}`);
  return lines.join("\n");
}

const USAGE = "usage: node harness/isolation/preflight.mjs [--json]";

export function main(argv, { env = process.env, platform = process.platform, fs = defaultFs, out = console.log, err = console.error } = {}) {
  if (argv.includes("--help")) { out(`${USAGE}\n\n${NOTE}`); return EXIT.clean; }
  // Unknown arguments are counted, not echoed, so a pasted secret is never printed back.
  const unknownArgs = argv.filter((a) => a !== "--json");
  if (unknownArgs.length > 0) { err(`${USAGE}\nunknown argument(s): ${unknownArgs.length}`); return EXIT.usage; }
  const report = inspectEnvironment({ env, platform, fs });
  out(argv.includes("--json") ? JSON.stringify(report, null, 2) : formatText(report));
  return report.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`preflight failed (${errorCode(error)}); treat the environment as unknown`);
    process.exitCode = EXIT.unknown;
  }
}
