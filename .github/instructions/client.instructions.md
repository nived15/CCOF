---
applyTo: "client/**,scripts/client/**"
description: "Developer client rules: config compatibility, sign-in methods, setup and restore scripts, no tokens in output."
---

# Developer clients (T2: runs on developer workstations)

## Purpose

The Node helper (`client/`) and the setup scripts (`scripts/client/`) connect Claude Code and Claude Desktop on a
developer's machine to the gateway. A broken release stops every developer, and a leaked token is a credential leak.

## Invariants

- **CLI-01:** the client config schema and `signInMethod` (`msal` | `azure-cli`) stay compatible, and every setup
  script has a restore script (`client/src/config.mjs`, `client/config.example.json`,
  `scripts/client/ClientGateway.Common.ps1`, `scripts/client/ClaudeCodeGateway.ps1`,
  `scripts/client/ClaudeDesktopGateway.ps1`). Known gap: no test checks the setup and restore pairing.
- **SEC-06:** never print, log or write a token outside the token cache.

## Key files

- `client/src/config.mjs`, `client/src/token-service.mjs`, `client/src/helper-token.mjs`, `client/src/cli.mjs`.
- `scripts/client/Set-ClaudeCodeGateway.ps1` with `scripts/client/Restore-ClaudeCodeGateway.ps1`;
  `scripts/client/Set-ClaudeDesktopGateway.ps1` with `scripts/client/Restore-ClaudeDesktopGateway.ps1`;
  `scripts/client/Set-DeveloperSignInRedirects.ps1` with `scripts/client/Restore-DeveloperSignInRedirects.ps1`.

## Decisions

- ADR-0041 Azure CLI developer sign-in; ADR-0050 import downloaded client configuration.
- ADR-0048 (`0048-claude-code-setup-on-macos-and-linux`): Claude Code setup on macOS and Linux.
- ADR-0026: developer sign-in and the gateway API share one registration; the resolver stays separate.

## Past mistakes

- **DG-1:** setup could not import a downloaded configuration; import now has rollback and clear errors.
- Off Windows only the Azure CLI sign-in has a helper; the scripts refuse other methods with
  `unsupported_sign_in_method`. Proved on Linux pwsh, not on a real Mac (MAC-8).
- K-7: `tests/Test-ConfigImport.ps1` can hang on Windows with VS Code open.

## Checks

```powershell
npm --prefix client test
pwsh -NoProfile -File tests/Test-ConfigImport.ps1
pwsh -NoProfile -File tests/Test-ConfigTransaction.ps1
pwsh -NoProfile -File tests/Test-ClientGateway.ps1
pwsh -NoProfile -File tests/Test-CrossPlatform.ps1
pwsh -NoProfile -File tests/Test-ClaudeCodePosix.ps1
```

## Do not

- Never add a setup script without its restore script, and never remove a restore path.
- Never rename a config key or a `signInMethod` value; add and default new keys.
- Never run the setup scripts against your own profile or sign in to a real tenant; tests use redirected folders.