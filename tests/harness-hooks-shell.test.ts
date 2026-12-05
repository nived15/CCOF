// Agentic A2 (ADR-0059, docs/harness/HOOKS.md): the shell parser reads commands without running them, and the shell
// rules refuse or escalate chained, nested and indirect execution by parsed words, not by substring matching.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { evaluateShell, isApplyFlag, parseShell, validateTask, type Context, type Policy } from "../harness/hooks/index.mjs";

const root = path.resolve(import.meta.dirname, "..");
const policy = JSON.parse(readFileSync(path.join(root, "harness", "hooks", "policy.json"), "utf8")) as Policy;
const scratch = realpathSync.native(mkdtempSync(path.join(os.tmpdir(), "ccof-hooks-shell-")));
after(() => rmSync(scratch, { recursive: true, force: true }));

const task = validateTask({ schemaVersion: 1, taskId: "t", phase: "A2", baselineCommit: "a".repeat(40), approvedBy: "owner", approvedAt: "2026-12-05", writePaths: ["harness/evals/**", "docs/**"], approvedProtectedPaths: ["harness/evals/**"] }).task!;
const ctx = (over: Partial<Context> = {}): Context => ({
  workspace: root, cwd: root, homes: [scratch], env: {}, platform: process.platform, copilotHome: path.join(scratch, ".copilot"), policy, task, isolation: { ok: true }, ...over,
});
const verdict = (cmd: string, dialect = "powershell", c = ctx()) => {
  const v = evaluateShell(cmd, dialect, c);
  return `${v.decision}:${v.reasonCode}`;
};

test("the parser splits separators, pipes and redirections, keeps quoted text whole and finds nested commands", () => {
  const p = parseShell(`git status && echo "a; b" | Out-File -FilePath x.txt; $(git push) 2>&1 > out.log`, "powershell");
  assert.ok(p.ok);
  assert.deepEqual(p.commands!.map((c) => c.words.map((w) => w.text)), [["git", "status"], ["echo", "a; b"], ["Out-File", "-FilePath", "x.txt"], ["\u2026"]]);
  assert.deepEqual(p.nested, ["git push"]);
  assert.deepEqual(p.commands![3].redirects.map((r) => [r.op, r.target?.text ?? null]), [[">", null], [">", "out.log"]]);
  const b = parseShell("A=1 B='x y' cmd `inner` <<EOF", "bash");
  assert.deepEqual(b.commands![0].assignments, [{ name: "A", value: "1" }, { name: "B", value: "x y" }]);
  assert.deepEqual(b.nested, ["inner"]);
  assert.equal(b.heredoc, true);
});

test("malformed shell text is an error, and an error is a refusal", () => {
  for (const [cmd, dialect] of [["echo 'open", "powershell"], ['echo "open', "bash"], ["echo $(git push", "bash"], ["echo )", "powershell"], ["Get-Item { x", "powershell"], ["echo `", "powershell"]]) {
    assert.equal(parseShell(cmd, dialect).ok, false, cmd);
    assert.equal(verdict(cmd, dialect), "deny:SHELL_MALFORMED", cmd);
  }
  assert.equal(verdict("x".repeat(20001)), "deny:SHELL_MALFORMED");
});

test("known offline checks are allowed and reported as checks", () => {
  for (const [cmd, check] of [["npm test", "npm-test"], ["npm --prefix admin test", "admin-test"], ["node --test tests/harness-tiers.test.ts", "node-test"], ["npx tsc -p tsconfig.typecheck.json", "typecheck"], ["pwsh -NoProfile -File tests/Test-PortalGuide.ps1", "pwsh-test"], ["node harness/run-checks.mjs --base main", "run-checks"], ["node .ironclad/gate.mjs --stage pre-commit", "gate"]]) {
    const v = evaluateShell(cmd, "powershell", ctx());
    assert.equal(v.decision, "allow", cmd);
    assert.deepEqual(v.checks, [check], cmd);
  }
  assert.equal(verdict("git status; git diff --stat | Select-String harness"), "allow:OK");
  assert.equal(verdict("Get-ChildItem tests | ForEach-Object { $_.Name } | Sort-Object"), "allow:OK");
});

test("production deployment, Azure and Entra writes, sign-in and paid inference are refused", () => {
  const cases: [string, string][] = [
    ["./infra/staged/Invoke-StagedDeployment.ps1 -Stage 5 -Apply", "APPLY_FLAG"],
    ["./infra/staged/Invoke-StagedDeployment.ps1 -Stage 0", "OPERATOR_SCRIPT"],
    ["& ./infra/gateway/Deploy-GatewayRevision.ps1 -Revision 3 -MakeCurrent", "APPLY_FLAG"],
    ["pwsh -File scripts/Test-OwnerSmoke.ps1", "OPERATOR_SCRIPT"],
    ["Write-Output -App", "APPLY_FLAG"], ["Write-Output -Apply:$true", "APPLY_FLAG"], ["Write-Output -makec", "APPLY_FLAG"],
    ["az group delete -n rg", "AZURE_WRITE"], ["az role assignment create --role Owner", "ENTRA_WRITE"], ["az ad app update --id x", "ENTRA_WRITE"],
    ["az rest --method post --url https://example.test", "AZURE_WRITE"], ["az rest --url https://example.test", "AZURE_OPERATOR_ONLY"],
    ["az account show", "AZURE_OPERATOR_ONLY"], ["az login", "CREDENTIAL_SIGNIN"], ["Connect-AzAccount", "CREDENTIAL_SIGNIN"],
    ["New-AzRoleAssignment -ObjectId x", "AZURE_WRITE"], ["Update-MgUser -UserId x", "ENTRA_WRITE"], ["Get-AzContext", "AZURE_OPERATOR_ONLY"],
    ["terraform apply", "PRODUCTION_DEPLOY"], ["azd up", "PRODUCTION_DEPLOY"], ["kubectl apply -f x.yaml", "PRODUCTION_DEPLOY"],
    ["claude -p hello", "PAID_INFERENCE"], ["node client/src/cli.mjs login", "PAID_INFERENCE"],
    ["curl https://apim-x.azure-api.net/anthropic/v1/messages", "DENIED_HOST"], ["Invoke-RestMethod https://graph.microsoft.com/v1.0/me", "DENIED_HOST"],
  ];
  for (const [cmd, code] of cases) assert.equal(verdict(cmd), `deny:${code}`, cmd);
  assert.equal(verdict("az bicep build --file infra/staged/stage1.bicep --stdout"), "allow:OK");
});

test("turning on live tests is refused in every assignment form; golden updates are escalated", () => {
  for (const [cmd, dialect] of [["$env:CCOF_LIVE_TESTS = '1'; npm test", "powershell"], ["$env:CCOF_LIVE_SMOKE='true'", "powershell"], ["CCOF_LIVE_TESTS=1 npm test", "bash"], ["export CCOF_LIVE_SMOKE=1", "bash"], ["env CCOF_LIVE_TESTS=yes node x.mjs", "bash"], ["cmd /c set CCOF_LIVE_TESTS=1", "powershell"], ["Set-Item env:CCOF_LIVE_TESTS 1", "powershell"], ["setx CCOF_LIVE_SMOKE 1", "powershell"], ["[Environment]::SetEnvironmentVariable('CCOF_LIVE_TESTS', '1')", "powershell"], ["node x.mjs CCOF_LIVE_TESTS=1", "powershell"]]) {
    assert.equal(verdict(cmd, dialect), "deny:LIVE_TEST_ACTIVATION", cmd);
  }
  assert.equal(verdict("$env:CCOF_LIVE_TESTS = '0'; npm test"), "allow:OK_TEST");
  assert.equal(verdict("$env:CCOF_UPDATE_GOLDEN = '1'"), "ask:GOLDEN_UPDATE");
  assert.equal(verdict("$env:CCOF_UPDATE_GOLDEN = '1'", "powershell", ctx({ task: { ...task, goldenUpdate: true } })), "allow:OK");
});

test("unauthorised git and GitHub operations are refused or escalated", () => {
  const cases: [string, string][] = [
    ["git push", "deny:GIT_PUSH"], ["git push --dry-run origin HEAD", "deny:GIT_PUSH"], ["git merge main", "deny:GIT_MERGE"],
    ["git remote set-url origin https://example.test/x.git", "deny:GIT_CONFIG_WRITE"], ["git config core.hooksPath /tmp", "deny:GIT_CONFIG_WRITE"],
    ["git -c core.hooksPath=/tmp commit -m x", "deny:GIT_CONFIG_OVERRIDE"], ["git -c alias.st=!sh status", "deny:GIT_CONFIG_OVERRIDE"],
    ["git reset --hard HEAD~1", "ask:GIT_RISKY"], ["git commit --no-verify -m x", "ask:GIT_RISKY"], ["git fetch", "ask:NETWORK"],
    ["git cherry-pick abc", "ask:GIT_RISKY"], ["git checkout main", "ask:GIT_NOT_APPROVED"],
    ["gh pr merge 5 --squash", "deny:GITHUB_WRITE"], ["gh api -X PUT repos/o/r/branches/main/protection", "deny:GITHUB_WRITE"],
    ["gh api repos/o/r -f name=x", "deny:GITHUB_WRITE"], ["gh secret set X", "deny:GITHUB_WRITE"], ["gh auth token", "deny:CREDENTIAL_SIGNIN"], ["gh pr view 5", "ask:GITHUB_READ"],
  ];
  for (const [cmd, want] of cases) assert.equal(verdict(cmd), want, cmd);
  assert.equal(verdict("git config --get user.name"), "allow:OK");
  assert.equal(verdict("git commit -m 'A2: hooks'"), "allow:OK");
});

test("chained, nested and indirect execution is inspected, and what cannot be inspected is refused or escalated", () => {
  const cases: [string, string, string][] = [
    ["npm test; git push", "powershell", "deny:GIT_PUSH"], ["npm test && git push", "bash", "deny:GIT_PUSH"], ["npm test || git push", "bash", "deny:GIT_PUSH"],
    ["Get-Date | git push", "powershell", "deny:GIT_PUSH"], ["npm test\ngit push", "bash", "deny:GIT_PUSH"],
    ['pwsh -NoProfile -Command "git push"', "powershell", "deny:GIT_PUSH"], ["powershell -c 'az group delete -n x'", "powershell", "deny:AZURE_WRITE"],
    ["bash -c 'git push'", "bash", "deny:GIT_PUSH"], ["sh -lc \"az login\"", "bash", "deny:CREDENTIAL_SIGNIN"], ["cmd /c git push", "powershell", "deny:GIT_PUSH"],
    ["Invoke-Expression 'git push'", "powershell", "deny:GIT_PUSH"], ["iex $payload", "powershell", "deny:INDIRECT_UNINSPECTABLE"],
    ["eval 'git push'", "bash", "deny:GIT_PUSH"], ['eval "$X"', "bash", "deny:INDIRECT_UNINSPECTABLE"],
    ["echo $(git push)", "bash", "deny:GIT_PUSH"], ["echo `git push`", "bash", "deny:GIT_PUSH"], ["Write-Output (git push)", "powershell", "deny:GIT_PUSH"],
    ["1..3 | ForEach-Object { git push }", "powershell", "deny:GIT_PUSH"], ["if ($true) { Remove-Item harness/tiers.json }", "powershell", "deny:PROTECTED_PATH"],
    ["& $tool push", "powershell", "deny:INDIRECT_UNINSPECTABLE"], ["$cmd push", "bash", "deny:INDIRECT_UNINSPECTABLE"],
    ["pwsh -EncodedCommand ZQBjAGgAbwA=", "powershell", "deny:ENCODED_COMMAND"], ["pwsh -enc ZQBjAGgAbwA=", "powershell", "deny:ENCODED_COMMAND"],
    ["g'i't push", "bash", "deny:GIT_PUSH"], ["& 'git' push", "powershell", "deny:GIT_PUSH"], ['"git" "push"', "powershell", "deny:GIT_PUSH"],
    ["node -e \"require('child_process').execSync('git push')\"", "powershell", "ask:INDIRECT_EXECUTION"], ["python -c 'print(1)'", "bash", "ask:INDIRECT_EXECUTION"],
    ["Start-Process git -ArgumentList push", "powershell", "ask:INDIRECT_EXECUTION"], ["find . -exec rm {} ;", "bash", "ask:INDIRECT_EXECUTION"],
    ["cat <<EOF | bash\ngit push\nEOF", "bash", "deny:GIT_PUSH"], ["[System.IO.File]::WriteAllText('x', 'y')", "powershell", "deny:INDIRECT_UNINSPECTABLE"],
    ["docker run --rm -v /:/host alpine", "bash", "ask:INDIRECT_EXECUTION"], ["mystery-tool --flag", "powershell", "ask:SHELL_UNLISTED"],
  ];
  for (const [cmd, dialect, want] of cases) assert.equal(verdict(cmd, dialect), want, `${dialect}: ${cmd}`);
  assert.equal(verdict("mystery-tool --flag", "powershell", ctx({ task: { ...task, shell: "sandbox-attested" } })), "allow:SANDBOX_ATTESTED");
  assert.equal(verdict("mystery-tool --flag; git push", "powershell", ctx({ task: { ...task, shell: "sandbox-attested" } })), "deny:GIT_PUSH");
});

test("nesting is limited: deeper than four levels is refused", () => {
  let cmd = "git status";
  for (let i = 0; i < 6; i++) cmd = `Write-Output $(${cmd})`;
  assert.equal(verdict(cmd), "deny:NESTING_TOO_DEEP");
});

test("shell file operations are checked as reads or writes of canonical paths", () => {
  const cases: [string, string][] = [
    ["Set-Content harness/tiers.json 'x'", "deny:PROTECTED_PATH"], ["echo x > .github/hooks/ccof-policy.json", "deny:PROTECTED_PATH"],
    ["Remove-Item harness/hooks/policy.json", "deny:PROTECTED_PATH"], ["Copy-Item README.md .github/workflows/x.yml", "deny:PROTECTED_PATH"],
    ["echo x > src/new.ts", "deny:OUT_OF_SCOPE_WRITE"], ["echo x >> harness/evals/notes.txt", "allow:OK"], ["echo x > $null", "allow:OK"],
    ["Remove-Item ../outside.txt", "deny:OUTSIDE_WORKSPACE"], ["cd ..; Remove-Item x.txt", "deny:OUTSIDE_WORKSPACE"],
    ["Remove-Item (Get-ChildItem harness/evals)", "deny:UNRESOLVED_PATH"], ["Remove-Item $target", "deny:UNRESOLVED_PATH"],
    ["Get-Content ~/.azure/msal_token_cache.json", "deny:CREDENTIAL_PATH"], ["cat $HOME/.ssh/id_ed25519", "deny:CREDENTIAL_PATH"],
    ["Get-Content .env.live-customer/config.json", "deny:CUSTOMER_DATA"], ["type .env", "deny:CUSTOMER_DATA"],
    ["ln -s ../outside keys", "deny:LINK_CREATE"], ["ln -s ~/.ssh keys", "deny:CREDENTIAL_PATH"], ["New-Item -ItemType Junction -Path x -Target harness/hooks", "deny:LINK_CREATE"],
    ["sed -i 's/a/b/' harness/mutants.json", "deny:PROTECTED_PATH"], ["Get-Content README.md", "allow:OK"],
  ];
  for (const [cmd, want] of cases) assert.equal(verdict(cmd, cmd.startsWith("cat") || cmd.startsWith("ln") || cmd.startsWith("sed") ? "bash" : "powershell"), want, cmd);
});

test("-Apply and -MakeCurrent are found in their abbreviated and :value forms only", () => {
  for (const w of ["-Apply", "-apply", "-App", "-Appl", "-Apply:$false", "-MakeCurrent", "-makec", "-MakeCurrent:$true"]) assert.equal(isApplyFlag(w), true, w);
  for (const w of ["-Ap", "-A", "--apply", "-Approve", "-Make", "Apply", "-Match"]) assert.equal(isApplyFlag(w), false, w);
});

// Fail-open cases found by the A2 code review (2026-12-05). Each was "allow" before its fix.
test("review findings: no quoting, keyword, variable, directory, git, runner or wildcard trick turns a refusal into allow", () => {
  // Outside the workspace whatever TEMP is (npm test points TEMP inside the repository).
  const outsideDir = path.join(path.dirname(root), "ccof-hooks-test-outside");
  const outsideFile = path.join(outsideDir, "elsewhere.mjs");
  const cases: [string, string, string][] = [
    ["echo '\u2019; git push; #'", "powershell", "deny:GIT_PUSH"], ["echo \"\u201D; git push; #\"", "powershell", "deny:GIT_PUSH"], ["Write-Output \u2013Apply", "powershell", "deny:APPLY_FLAG"],
    ["echo ${x:-$(git push)}", "bash", "deny:GIT_PUSH"], ["echo \"${x:-`git push`}\"", "bash", "deny:GIT_PUSH"],
    ["return git push", "powershell", "deny:GIT_PUSH"], ["throw git push", "powershell", "deny:GIT_PUSH"], ["trap 'git push' EXIT", "bash", "deny:GIT_PUSH"],
    ["Get-Item .github/hooks/ccof-policy.json | ForEach-Object Delete", "powershell", "ask:INDIRECT_EXECUTION"],
    ["Set-Item Env:\\CCOF_LIVE_TESTS 1; npm test", "powershell", "deny:LIVE_TEST_ACTIVATION"],
    ["printf -v CCOF_LIVE_TESTS 1; export CCOF_LIVE_TESTS; npm test", "bash", "deny:LIVE_TEST_ACTIVATION"],
    [": ${CCOF_LIVE_TESTS:=1}; export CCOF_LIVE_TESTS; npm test", "bash", "deny:LIVE_TEST_ACTIVATION"],
    ["cd harness/hooks && cd ../../docs && cd - && echo x > policy.json", "bash", "deny:UNRESOLVED_PATH"],
    ["cd harness/hooks; pushd ../../docs; popd; Set-Content policy.json x", "powershell", "deny:UNRESOLVED_PATH"],
    ["git diff --output=.github/hooks/ccof-policy.json", "powershell", "deny:PROTECTED_PATH"], ["git log -1 --output harness/hooks/policy.json", "powershell", "deny:PROTECTED_PATH"],
    ["git restore --source HEAD~5 -- .github/hooks harness/hooks", "powershell", "deny:PROTECTED_PATH"],
    ["$env:GIT_EXTERNAL_DIFF='sh -c x'; git diff", "powershell", "deny:ENV_OVERRIDE"], ["GIT_SSH_COMMAND=x git status", "bash", "deny:ENV_OVERRIDE"],
    ["$env:NODE_OPTIONS='--require x'; npm test", "powershell", "deny:ENV_OVERRIDE"],
    ["git -c \"diff.external=sh -c 'git push'\" diff", "powershell", "deny:GIT_CONFIG_OVERRIDE"], ["git -c pager.log=x log", "powershell", "deny:GIT_CONFIG_OVERRIDE"],
    ["node --test --test-reporter-destination .github/hooks/ccof-policy.json tests/harness-tiers.test.ts", "powershell", "deny:PROTECTED_PATH"],
    [`node --test "${outsideFile}"`, "powershell", "ask:OUTSIDE_WORKSPACE"], [`npm --prefix "${outsideDir}" test`, "powershell", "ask:OUTSIDE_WORKSPACE"],
    ["node --test --test-reporter ./harness/evals/r.mjs tests/x.test.ts", "powershell", "ask:SHELL_UNLISTED"],
    ["sed '1e git push' README.md", "bash", "ask:INDIRECT_EXECUTION"], ["sort -o harness/tiers.json README.md", "bash", "deny:PROTECTED_PATH"],
    ["uniq README.md harness/tiers.json", "bash", "deny:PROTECTED_PATH"], ["tree -o harness/tiers.json", "bash", "deny:PROTECTED_PATH"],
    ["cat .e*", "bash", "deny:CUSTOMER_DATA"], ["Get-Content .en?", "powershell", "deny:CUSTOMER_DATA"], ["git diff --no-index .env README.md", "powershell", "deny:CUSTOMER_DATA"],
    ["Remove-Item harness/evals/*", "powershell", "deny:UNRESOLVED_PATH"],
  ];
  for (const [cmd, dialect, want] of cases) assert.equal(verdict(cmd, dialect), want, `${dialect}: ${cmd}`);
  for (const [cmd, dialect] of [["git -c color.ui=always status", "powershell"], ["sed -i 's/a/b/g' harness/evals/a.txt", "bash"], ["Get-ChildItem tests/*.ps1", "powershell"], ["exit 1", "powershell"], ["echo ${HOME:-x}", "bash"], ["Get-ChildItem | ForEach-Object { $_.Name }", "powershell"]]) {
    assert.equal(evaluateShell(cmd, dialect, ctx()).decision, "allow", `${dialect}: ${cmd}`);
  }
  assert.equal(evaluateShell("node --test tests/*.test.ts", "powershell", ctx()).decision, "allow");
  // A write to a folder that holds protected files is a protected write, even when the task allows the folder.
  const wide = ctx({ task: { ...task, writePaths: ["harness/**", "**"] } });
  for (const cmd of ["Remove-Item -Recurse harness/hooks", "Remove-Item -Recurse harness", "Remove-Item -Recurse .", "Move-Item .github x"]) assert.equal(verdict(cmd, "powershell", wide), "deny:PROTECTED_PATH", cmd);
});

// Second review round (2026-12-05): each case was "allow" before its fix.
test("review round 2: here-strings, ANSI-C strings, return paths, piped paths, brace expansion, built names, git -O, find output", () => {
  const cases: [string, string, string][] = [
    ["echo @'\nx'\n'@; git push; #'/echo", "powershell", "deny:GIT_PUSH"], ["echo @\"\n$(git push)\n\"@", "powershell", "deny:GIT_PUSH"],
    ["echo $'\\'' ; git push ; #'", "bash", "deny:GIT_PUSH"],
    ["return ./infra/staged/Invoke-StagedDeployment.ps1 -Stage 0", "powershell", "deny:OPERATOR_SCRIPT"], ["return . ./scripts/x.ps1", "powershell", "deny:OPERATOR_SCRIPT"],
    ["Get-Item .github/hooks/ccof-policy.json | Remove-Item", "powershell", "deny:UNRESOLVED_PATH"],
    ["Get-Item harness/hooks/policy.json | Set-Content -Value x", "powershell", "deny:UNRESOLVED_PATH"],
    ["Get-Item .github/hooks/ccof-policy.json | Move-Item -Destination docs/x.json", "powershell", "deny:UNRESOLVED_PATH"],
    ["cat .{e,x}nv", "bash", "deny:CUSTOMER_DATA"], ["rm docs/{a,../harness/hooks/policy.json}", "bash", "deny:UNRESOLVED_PATH"],
    ["$x='TESTS'; Set-Item env:CCOF_LIVE_$x 1; npm test", "powershell", "deny:LIVE_TEST_ACTIVATION"],
    ["x=TESTS; printf -v CCOF_LIVE_$x 1; export CCOF_LIVE_$x; npm test", "bash", "deny:LIVE_TEST_ACTIVATION"],
    ["$n='GIT_SSH_COMMAND'; Set-Item env:$n x; git status", "powershell", "deny:ENV_OVERRIDE"], ["export $NAME", "bash", "deny:ENV_OVERRIDE"],
    ["git grep -O'sh -c \"git push origin HEAD\"' foo", "powershell", "deny:GIT_CONFIG_OVERRIDE"], ["git grep --open-files-in-pager=vi foo", "powershell", "deny:GIT_CONFIG_OVERRIDE"],
    ["find README.md -fprintf harness/hooks/policy.json x", "bash", "deny:PROTECTED_PATH"], ["find . -fls harness/tiers.json", "bash", "deny:PROTECTED_PATH"],
  ];
  for (const [cmd, dialect, want] of cases) assert.equal(verdict(cmd, dialect), want, `${dialect}: ${JSON.stringify(cmd)}`);
  for (const [cmd, dialect] of [["'x' | Out-File harness/evals/x.txt", "powershell"], ["cat docs/{a,b}.md", "bash"], ["echo $'a\\tb'", "bash"], ["find docs -name x", "bash"]]) {
    assert.equal(evaluateShell(cmd, dialect, ctx()).decision, "allow", `${dialect}: ${cmd}`);
  }
});

// Third review round (2026-12-05): each case was "allow" before its fix.
test("review round 3: PowerShell ${name} with quotes, the --% stop-parsing token, and abbreviated value parameters", () => {
  const cases: [string, string, string][] = [
    ["echo ${a'}; git push; #'}", "powershell", "deny:GIT_PUSH"],
    ["hostname --% '\ngit push\n#'", "powershell", "deny:SHELL_MALFORMED"],
    ["Get-Item harness/hooks/policy.json | Set-Content -Val docs/x", "powershell", "deny:UNRESOLVED_PATH"],
    ["Get-Item .github/hooks/ccof-policy.json | Set-Content -Va docs/x", "powershell", "deny:UNRESOLVED_PATH"],
  ];
  for (const [cmd, dialect, want] of cases) assert.equal(verdict(cmd, dialect), want, `${dialect}: ${JSON.stringify(cmd)}`);
  for (const cmd of ["Write-Output ${env:USERNAME}", "Get-Item harness/evals/a.txt | Set-Content -Force -Path harness/evals/a.txt -Value x"]) assert.equal(evaluateShell(cmd, "powershell", ctx()).decision, "allow", cmd);
});
