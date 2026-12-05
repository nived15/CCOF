---
applyTo: "admin/ui-v3/**,admin/ui/**,admin/dev/**,admin/Build-Ui.mjs"
description: "Admin console UI rules: group-only console, shared text rules, accessibility of identifiers, build output."
---

# Admin console UI (T1)

## Purpose

The React console (`admin/ui-v3/`) is how administrators onboard groups and read budgets. `admin/ui/` is the earlier
console, kept for older deployments. The server enforces every rule; the console only helps.

## Invariants

No register invariant has its code here. Keep these in mind:

- **SEC-07:** link and act on group object IDs; a display name is a label only.
- **SEC-06:** never show or store a token in the page, local storage or a download.

## Key files

- `admin/ui-v3/main.tsx`, `admin/ui-v3/lib/api.ts` (calls the admin API), `admin/ui-v3/lib/router.ts`,
  `admin/ui-v3/pages/`, `admin/ui-v3/components/`.
- `admin/Build-Ui.mjs` builds the bundles into the gitignored `ui-dist` folders.
- `admin/dev/` holds the local demo server (`npm --prefix admin run demo`).

## Decisions

- ADR-0054 the console manages groups only (legacy project pages removed, server support kept).
- ADR-0032 directory user labels; ADR-0037 one user-tag label.

## Past mistakes

- Names: invisible-only and bidi-spoofed names were accepted (AO-6, admin API area). Use the shared
  `admin/src/text-rules.ts`; do not write a second copy in the console.
- Scope links must point only to group IDs, never to historical project IDs (`admin/tests/ui-navigation.test.ts`).
- `admin/ui/app.js` is over the file-size budget (gate warning); do not grow it.

## Checks

```powershell
npm --prefix admin test                  # includes ui-v3, ui-navigation, ui-groups and ui-user-tags tests
npx tsc -p tsconfig.typecheck.json
```

## Do not

- Never edit the built `ui-dist` output (rule 6); change the source and rebuild.
- Never put a rule only in the console; the server must enforce it.
- Never add a dependency for the UI without asking (rule 8).