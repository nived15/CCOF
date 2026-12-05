// Agentic A1 (ADR-0058, docs/harness/ISOLATION.md): the offline isolation preflight finds credential variables,
// credential caches and live flags, treats an uninspectable path as unknown, uses the right exit codes and never
// prints a credential value or an absolute path. Every credential here is synthetic; every path is a temporary folder.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { EXIT, inspectEnvironment, main, type PreflightFs } from "../harness/isolation/preflight.mjs";

const root = path.resolve(import.meta.dirname, "..");
const script = path.join(root, "harness", "isolation", "preflight.mjs");
const scratch = mkdtempSync(path.join(os.tmpdir(), "ccof-preflight-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

// Only what Node needs to start. On Windows the child also gets a few required variables (for example USERPROFILE)
// from this process when they are missing, so every command-line test sets HOME and USERPROFILE itself.
const SYSTEM = new Set(["SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "COMSPEC"]);
const systemEnv: Record<string, string> = Object.fromEntries(
  Object.entries(process.env).filter((e): e is [string, string] => SYSTEM.has(e[0].toUpperCase()) && typeof e[1] === "string"),
);

const secret = () => `SYNTHETIC-NOT-A-SECRET-${randomUUID()}`;
const marker = `SYNTHETIC-FILE-CONTENT-${randomUUID()}`;

function write(file: string, text = marker) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// A fresh, empty workstation layout: home, local and roaming app data.
function workstation() {
  const dir = mkdtempSync(path.join(scratch, "ws-"));
  const home = path.join(dir, "home");
  const local = path.join(dir, "local");
  const roaming = path.join(dir, "roaming");
  for (const d of [home, local, roaming]) mkdirSync(d);
  return { dir, home, local, roaming, env: { ...systemEnv, HOME: home, USERPROFILE: home, LOCALAPPDATA: local, APPDATA: roaming } as Record<string, string> };
}

function run(env: Record<string, string>, args: string[] = []) {
  const r = spawnSync(process.execPath, [script, ...args], { env, encoding: "utf8", cwd: root });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const names = (env: Record<string, string>) => inspectEnvironment({ env }).findings.map((f) => f.name);

test("a clean development environment passes with exit 0, and live flags set to off are accepted", () => {
  const ws = workstation();
  // Harmless Azure CLI and tool files that exist without any sign-in (for example after az bicep install).
  write(path.join(ws.home, ".azure", "az.json"), "{}");
  write(path.join(ws.home, ".azure", "bin", "bicep"), "binary");
  mkdirSync(path.join(ws.home, ".aws", "sso", "cache"), { recursive: true });
  const env = { ...ws.env, CCOF_LIVE_TESTS: "0", CCOF_LIVE_SMOKE: "", CCOF_UPDATE_GOLDEN: "false" };
  const r = run(env);
  assert.equal(r.status, EXIT.clean, r.out);
  assert.match(r.out, /Result: CLEAN \(0 unsafe, 0 unknown\)\. Exit 0\./);
  assert.match(r.out, /not a sandbox/);
});

test("Azure credential and identity variables are unsafe (exit 1)", () => {
  const ws = workstation();
  const vars = ["AZURE_CLIENT_ID", "AZURE_CLIENT_SECRET", "AZURE_TENANT_ID", "AZURE_SUBSCRIPTION_ID", "ARM_CLIENT_SECRET", "AZURE_FEDERATED_TOKEN_FILE", "AZURE_STORAGE_CONNECTION_STRING"];
  const env = { ...ws.env, ...Object.fromEntries(vars.map((v) => [v, secret()])) };
  const report = inspectEnvironment({ env });
  assert.equal(report.result, "unsafe");
  assert.deepEqual(report.findings.map((f) => f.name).sort(), [...vars].sort());
  assert.ok(report.findings.every((f) => f.category === "azure-credential" && f.kind === "variable"));
  assert.equal(run(env).status, EXIT.unsafe);
});

test("cached Azure accounts and tokens are unsafe, wherever the Azure CLI, Azure PowerShell or the CCOF client keeps them", () => {
  const ws = workstation();
  const azureConfig = path.join(ws.dir, "az-config");
  write(path.join(ws.home, ".azure", "azureProfile.json"));
  write(path.join(ws.home, ".azure", "msal_token_cache.json"));
  write(path.join(ws.home, ".Azure", "AzureRmContext.json"));
  write(path.join(azureConfig, "msal_token_cache.bin"));
  write(path.join(azureConfig, "service_principal_entries.json"));
  write(path.join(ws.local, "ClaudeGateway", "az", "msal_token_cache.json"));
  write(path.join(ws.local, "ClaudeGateway", "cache", "abc", "tokens.bin"));
  write(path.join(ws.home, ".config", "ClaudeGateway", "az", "azureProfile.json"));
  const found = names({ ...ws.env, AZURE_CONFIG_DIR: azureConfig });
  for (const expected of [
    "~/.azure/azureProfile.json", "~/.azure/msal_token_cache.json", "~/.Azure/AzureRmContext.json",
    "$AZURE_CONFIG_DIR/msal_token_cache.bin", "$AZURE_CONFIG_DIR/service_principal_entries.json",
    "%LOCALAPPDATA%/ClaudeGateway/az", "%LOCALAPPDATA%/ClaudeGateway/cache", "~/.config/ClaudeGateway/az",
  ]) assert.ok(found.includes(expected), `${expected} not reported: ${found.join(", ")}`);
  assert.equal(run({ ...ws.env, AZURE_CONFIG_DIR: azureConfig }).status, EXIT.unsafe);
});

test("managed identity and workload identity indicators are unsafe", () => {
  const ws = workstation();
  const vars = ["IDENTITY_ENDPOINT", "IDENTITY_HEADER", "MSI_ENDPOINT", "MSI_SECRET", "IMDS_ENDPOINT", "AZURE_AUTHORITY_HOST"];
  const report = inspectEnvironment({ env: { ...ws.env, ...Object.fromEntries(vars.map((v) => [v, secret()])) } });
  assert.equal(report.exitCode, EXIT.unsafe);
  assert.deepEqual(report.findings.filter((f) => f.category === "managed-identity").map((f) => f.name).sort(), [...vars].sort());
});

test("other cloud, GitHub, model and SSH credentials are unsafe", () => {
  const ws = workstation();
  const vars: Record<string, string> = {
    AWS_ACCESS_KEY_ID: "aws", AWS_SECRET_ACCESS_KEY: "aws", GOOGLE_APPLICATION_CREDENTIALS: "google-cloud", GH_TOKEN: "github-token",
    COPILOT_GITHUB_TOKEN: "github-token", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "github-oidc", ANTHROPIC_API_KEY: "model-api",
    CCOF_TOKEN_HELPER: "ccof-client", SSH_AUTH_SOCK: "ssh-agent", KUBECONFIG: "kubernetes",
  };
  write(path.join(ws.home, ".aws", "credentials"));
  write(path.join(ws.home, ".config", "gcloud", "application_default_credentials.json"));
  write(path.join(ws.home, ".config", "gh", "hosts.yml"));
  write(path.join(ws.roaming, "GitHub CLI", "hosts.yml"));
  write(path.join(ws.home, ".ssh", "id_ed25519"));
  write(path.join(ws.home, ".kube", "config"));
  write(path.join(ws.home, ".docker", "config.json"));
  const report = inspectEnvironment({ env: { ...ws.env, ...Object.fromEntries(Object.keys(vars).map((v) => [v, secret()])) } });
  const byName = new Map(report.findings.map((f) => [f.name, f.category]));
  for (const [name, category] of Object.entries(vars)) assert.equal(byName.get(name), category, name);
  for (const [name, category] of Object.entries({
    "~/.aws/credentials": "aws", "~/.config/gcloud/application_default_credentials.json": "google-cloud",
    "~/.config/gh/hosts.yml": "github-cli", "%APPDATA%/GitHub CLI/hosts.yml": "github-cli", "~/.ssh/id_ed25519": "ssh-key",
    "~/.kube/config": "kubernetes", "~/.docker/config.json": "container-registry",
  })) assert.equal(byName.get(name), category, name);
  assert.equal(report.exitCode, EXIT.unsafe);
});

test("enabled live-test and golden-update flags are unsafe; off values are not", () => {
  const ws = workstation();
  for (const [flag, value] of [["CCOF_LIVE_TESTS", "1"], ["CCOF_LIVE_SMOKE", "true"], ["CCOF_UPDATE_GOLDEN", "1"], ["CCOF_LIVE_TESTS", " yes "]]) {
    const report = inspectEnvironment({ env: { ...ws.env, [flag]: value } });
    assert.deepEqual(report.findings.map((f) => [f.kind, f.name]), [["flag", flag]], `${flag}=${value}`);
    assert.equal(report.exitCode, EXIT.unsafe);
  }
  for (const value of ["0", "", "false", "OFF", "no"]) assert.equal(inspectEnvironment({ env: { ...ws.env, CCOF_LIVE_TESTS: value } }).result, "clean", value);
  assert.equal(run({ ...ws.env, CCOF_LIVE_SMOKE: "1" }).status, EXIT.unsafe);
});

// A real file system, except that the paths a test names fail with the given error code.
function failingFs(fail: Record<string, string>): PreflightFs {
  const check = (p: string) => {
    for (const [suffix, code] of Object.entries(fail)) {
      if (p.split(path.sep).join("/").endsWith(suffix)) throw Object.assign(new Error(`synthetic ${code} at ${p}`), { code });
    }
  };
  return { lstat: (p) => { check(p); return lstatSync(p); }, readdir: (p) => { check(p); return readdirSync(p); } };
}

test("a credential path that cannot be inspected is unknown (exit 2), and unsafe wins over unknown", () => {
  const ws = workstation();
  const denied = inspectEnvironment({ env: ws.env, fs: failingFs({ ".azure/msal_token_cache.json": "EACCES" }) });
  assert.equal(denied.result, "unknown");
  assert.equal(denied.exitCode, EXIT.unknown);
  assert.deepEqual(denied.findings.map((f) => [f.level, f.name, f.reason]), [["unknown", "~/.azure/msal_token_cache.json", "cannot inspect (EACCES)"]]);
  const base = inspectEnvironment({ env: ws.env, fs: failingFs({ "/local": "EPERM" }) });
  assert.deepEqual(base.findings.map((f) => [f.level, f.name]), [["unknown", "%LOCALAPPDATA%"]]);
  const folder = inspectEnvironment({ env: ws.env, fs: failingFs({ ".aws/sso/cache": "EACCES" }) });
  assert.equal(folder.result, "unknown");
  const both = inspectEnvironment({ env: { ...ws.env, AZURE_CLIENT_SECRET: secret() }, fs: failingFs({ ".kube/config": "EIO" }) });
  assert.equal(both.result, "unsafe");
  assert.equal(both.exitCode, EXIT.unsafe);
  assert.deepEqual(both.counts, { unsafe: 1, unknown: 1 });
});

test("a missing or unusable home folder is unknown (exit 2)", () => {
  const ws = workstation();
  // In process: on Windows, a child process gets USERPROFILE from its parent when it is missing.
  const lines: string[] = [];
  assert.equal(main([], { env: {}, platform: "win32", out: (s) => lines.push(s) }), EXIT.unknown);
  assert.match(lines.join("\n"), /home folder not set/);
  assert.equal(inspectEnvironment({ env: { HOME: "relative/home" }, platform: "linux" }).result, "unknown");
  const homeIsFile = path.join(ws.dir, "home-file");
  writeFileSync(homeIsFile, "x");
  const r = run({ ...systemEnv, HOME: homeIsFile, USERPROFILE: homeIsFile });
  assert.equal(r.status, EXIT.unknown, r.out);
  assert.match(r.out, /UNKNOWN path +~ +\[base\] not a folder/);
});

test("output never contains a credential value, file content or an absolute path, in text or JSON", () => {
  const ws = workstation();
  const values: Record<string, string> = {};
  for (const n of ["AZURE_CLIENT_SECRET", "AZURE_PASSWORD", "MSI_SECRET", "GH_TOKEN", "AWS_SECRET_ACCESS_KEY", "ANTHROPIC_AUTH_TOKEN", "SSH_AUTH_SOCK"]) values[n] = secret();
  write(path.join(ws.home, ".azure", "msal_token_cache.json"));
  write(path.join(ws.local, "ClaudeGateway", "az", "msal_token_cache.json"));
  const env = { ...ws.env, ...values, AZURE_CONFIG_DIR: path.join(ws.dir, "az-config") };
  write(path.join(env.AZURE_CONFIG_DIR, "accessTokens.json"));
  for (const args of [[], ["--json"]]) {
    const r = run(env, args);
    assert.equal(r.status, EXIT.unsafe);
    for (const v of Object.values(values)) assert.ok(!r.out.includes(v), "a variable value was printed");
    assert.ok(!r.out.includes(marker), "file content was printed");
    assert.ok(!r.out.includes(scratch) && !r.out.includes(ws.home), "an absolute path was printed");
    assert.doesNotMatch(r.out, /SYNTHETIC-/);
  }
  const report = JSON.parse(run(env, ["--json"]).out);
  assert.equal(report.result, "unsafe");
  assert.ok(report.findings.every((f: { name: string }) => /^(~|\$[A-Z_]+|%[A-Z]+%)(\/|$)|^[A-Z][A-Z0-9_]*$/.test(f.name)), "names are variables or base-relative paths");
});

test("unknown arguments exit 3 without echoing them; --help exits 0 with the limits stated", () => {
  const leaked = secret();
  const lines: string[] = [];
  assert.equal(main(["--token", leaked], { env: {}, out: (s) => lines.push(s), err: (s) => lines.push(s) }), EXIT.usage);
  assert.ok(!lines.join("\n").includes(leaked));
  const help: string[] = [];
  assert.equal(main(["--help"], { out: (s) => help.push(s) }), EXIT.clean);
  assert.match(help.join("\n"), /not a sandbox[\s\S]*cannot\s+prove isolation/);
});

test("variable names match without regard to case, as on Windows", () => {
  const ws = workstation();
  const report = inspectEnvironment({ env: { ...ws.env, azure_client_secret: secret(), Ccof_Live_Tests: "1" } });
  assert.deepEqual(report.findings.map((f) => f.name).sort(), ["Ccof_Live_Tests", "azure_client_secret"]);
});

test("off Windows, a differently cased twin cannot hide a live flag or move the home folder", () => {
  const ws = workstation();
  const flag = inspectEnvironment({ env: { HOME: ws.home, CCOF_LIVE_TESTS: "1", ccof_live_tests: "0" }, platform: "linux" });
  assert.deepEqual(flag.findings.map((f) => f.name), ["CCOF_LIVE_TESTS"]);
  write(path.join(ws.home, ".azure", "msal_token_cache.json"));
  const decoy = path.join(ws.dir, "decoy");
  mkdirSync(decoy);
  const home = inspectEnvironment({ env: { HOME: ws.home, home: decoy }, platform: "linux" });
  assert.deepEqual(home.findings.map((f) => f.name), ["~/.azure/msal_token_cache.json"]);
});

test("a credential folder that is a link to another folder is unsafe, not absent", () => {
  const ws = workstation();
  const target = path.join(ws.dir, "real-sso-cache");
  write(path.join(target, "token.json"));
  mkdirSync(path.join(ws.home, ".aws", "sso"), { recursive: true });
  symlinkSync(target, path.join(ws.home, ".aws", "sso", "cache"), "junction");
  const report = inspectEnvironment({ env: ws.env });
  assert.deepEqual(report.findings.map((f) => [f.level, f.name]), [["unsafe", "~/.aws/sso/cache"]]);
});

test("a home folder that is set but does not exist is unknown, not clean", () => {
  const ws = workstation();
  const missing = path.join(ws.dir, "no-such-home");
  const report = inspectEnvironment({ env: { HOME: missing, USERPROFILE: missing }, platform: process.platform });
  assert.equal(report.result, "unknown");
  assert.deepEqual(report.findings.map((f) => [f.level, f.name]), [["unknown", "~"]]);
});
