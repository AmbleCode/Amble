# Workspace cleanup (app)

A reviewed cleanup panel over one host's registered workspaces. The panel is a
presentation and selection model; every fact comes from the host scan response
and every removal goes through the host's cleanup RPC.

## Entry points

- `host-panel.tsx` — `HostWorkspaceCleanupPanel({ serverId, projectId, workspaceId?, active? })`.
  Binds the existing host runtime client, connection status, host label and
  `workspaceCleanup` capability. Public route entry.
- `panel.tsx` — `WorkspaceCleanupPanel` (bridge-injected). Renders desktop and
  compact layouts, filters, sort, row selection, exact confirmation, progress,
  partial/unknown results and recovery.
- `model.ts` — `WorkspaceCleanupModel`. Scan/removal lifecycle, draft retention,
  selection cap, stale-reply protection, unknown-result policy.
- `host-bridge.ts` — adapts `DaemonClient` methods to the narrow bridge; adds
  local abort/cancel and progress-subscription disposal.
- `contracts.ts` — bridge and exact host client signatures.

## Retention map

| Existing behavior                    | Where it stays                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Workspace archive / remove directory | Injected canonical archive owner; this feature never deletes.                                          |
| Running agents and terminals         | Host scan/archive adapter blockers; protected rows.                                                    |
| Dirty/uncommitted work               | Host Git evidence blocker; protected rows.                                                             |
| Unmerged/unproven branch             | `mergedIntoBase` blocker; protected rows.                                                              |
| Pinned/main workspaces               | Host blockers; protected rows, always listed.                                                          |
| Search/sort drafts                   | Model state; retained across refresh and scope rebind.                                                 |
| Selection                            | Retained across refresh while rows remain selectable; cleared on host/project change or after removal. |
| Confirmation                         | In-panel review of the exact selected rows; host rechecks each before archiving.                       |
| Partial failure                      | Per-row results retained; failed rows can be reviewed again.                                           |
| Unconfirmed result                   | Explicit `unknown` result; refresh and review before any retry.                                        |
| Desktop/compact                      | One component; `useIsCompactFormFactor` changes stacking, not capability.                              |
| Host capability gate                 | `useHostFeature(..., "workspaceCleanup")`; older hosts show an update message.                         |
| Disconnected computer                | Explicit disconnected state; no request sent.                                                          |
| Bot/schedule origin label            | Host reason (`bot-run` / `automation-run`); row badge and review row, localized. No protection change. |

## Behavior notes

- A protected row is listed with its reason and cannot be checked. Protection is
  never implied by color alone: the row carries a text tier and blocker label.
- A workspace a Bot run or a schedule run created carries its localized origin
  badge. The label explains why the workspace exists; it does not make the row
  removable and does not change any protection.
- “Select all shown” adds only selectable rows and stops at 50 workspaces. The
  panel explains the cap.
- Refresh keeps the current rows visible while the new scan runs, then drops
  selections that vanished or became protected and says how many were dropped.
- A new computer or project rebinds the model. Search, readiness filter and sort
  survive; selection and confirmation do not.
- Removal progress names the current project/workspace. “Stop after current
  workspace” asks the host to stop before the next archived record; it does not
  pretend a completed effect was undone.
- Results separate `removed`, `failed` and `unknown`. Unknown results cannot be
  retried from the result view; “Refresh and review again” starts a new scan.

## Tests

```
cd app/packages/app
npx vitest run src/features/workspaces/workspace-cleanup/model.test.ts --maxWorkers=1
npx vitest run src/i18n/workspace-cleanup-resources.test.ts --maxWorkers=1
npx vitest run --project browser src/features/workspaces/workspace-cleanup/panel.browser.test.tsx src/features/workspaces/workspace-cleanup/host-panel.browser.test.tsx --maxWorkers=1
```

The browser cases use real controls (search, checkboxes, review, remove),
dark/light and desktop/compact widths, a failed scan with draft retention, a
partial removal, an unknown result and an unsupported/disconnected host.

## Validation status (2026-10-20)

The parent unit run exposed fixture defects in the cleanup bridge/model suites.
The fixtures are corrected; every cleanup unit/browser check remains **NEEDS
VALIDATION** until the parent reruns the precise suites. No pass is claimed.

## Ownership

Shared protocol registration, session/client methods, navigation and capability
flags are parent-owned. See
[INTEGRATION.md](../../../server/src/features/workspaces/workspace-cleanup/INTEGRATION.md).

Parts of the server feature include MIT-licensed work, Copyright (c) 2026 Lovecast Inc.
(see `legal/third-party-notices.txt`).
