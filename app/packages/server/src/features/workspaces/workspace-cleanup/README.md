# Workspace cleanup

A reviewed cleanup view over existing workspaces. The host scans its own
registered workspaces for bounded facts, the client sends back an exact
selection with each row's review fingerprint, and the host re-derives the row
immediately before asking its existing archive owner to archive it.

This feature does not delete directories, archive agents or kill terminals. It
calls the injected canonical archive port and keeps its own pre-dispatch
protection.

## Entry points

- `scan.ts` — bounded read-only scan. Three workspaces at a time, a maximum
  response size, a directory-size walk with entry/depth/time bounds, and
  explicit `unknown` rows for unavailable agent/terminal/setup/Git evidence.
- `directory-size.ts` — apparent-size walk. Never follows symbolic links;
  refuses a filesystem root; reports `at-least` when a bound stops the walk.
- `service.ts` — scan/remove orchestration. Removal is sequential, re-scans one
  workspace with a forced Git read, compares the reviewed fingerprint, checks
  authorization again, then dispatches. A failed row does not stop later rows.
- `archive-adapter.ts` — canonical archive port. Requires the exact reviewed
  fingerprint at entry and fresh stable identity plus live blockers before every
  effect, including teardown after this operation's own record commit.
- `session.ts` — authorization before parsing, one operation at a time,
  correlated progress, cancellation and disposal.
- `integration.ts` — `createWorkspaceCleanupFeature` composes the service and
  session for one client session.

## Safety posture

The canonical workspace archive is **not** a running-work guard: it archives
live agents, kills workspace terminals and can remove an owned worktree. This
feature therefore protects the row before dispatch:

- `main-workspace`, `pinned`, `not-a-git-checkout`, `workspace-unavailable`;
- `running-agent`, `unknown-agent-state`;
- `active-terminals`, `setup-running`, `unknown-activity-state`;
- `dirty-files`, `unknown-git-status`, `unknown-upstream`, `unpushed-commits`;
- `branch-not-merged`, `merge-state-unknown`, `open-review`.

An absent activity port is not zero work: it makes every row
`unknown-activity-state` and protected. The same applies to a failing agent,
Git or activity provider.

The reviewed fingerprint is a stable basis: workspace/project identity, branch,
worktree kind, pin, Git state/review counts, private `headOid`,
`checkoutIdentity`, and `mergedIntoBase`. Timestamps and live activity counts are
excluded because the canonical archive changes them itself; they are still
checked as blockers before every pre-commit effect. After `onRecordArchived`,
the adapter continues to re-inspect stable identity and live blockers, so a new
dirty file, new HEAD, new pin or newly running work still fences teardown.

Success requires both this operation's `onRecordArchived` notification and the
persisted record at the exact archived timestamp. A lost response after effects
is reported as `unknown`, never as removed or safely kept. Unknown results
require a fresh scan and a new review; they are not retried automatically.

## Protocol

`@getpaseo/protocol/workspace-cleanup` owns:

- `workspace.cleanup.scan.request` / `.response` / `.progress`
- `workspace.cleanup.remove.request` / `.response`
- `workspace.cleanup.progress`
- `workspace.cleanup.cancel.request` / `.response`

The wire carries project/workspace names, branch, bounded facts and verdicts.
It never carries absolute paths, file lists, Git output or raw errors.

`origin` is durable host storage on the workspace record, not a wire field. It is
written only when a Bot run or a schedule run creates the workspace
(`bot-run` / `automation-run`), never for a person's workspace, a restored record
or a record that predates the field. The scanner turns it into the matching
reason. That reason is sent only to clients advertising
`workspace_cleanup_origin_reasons_v1`, because previous-release clients validate
the reasons list strictly.

## Authorization and capability

- Scan: `workspace.read` (root composition uses `daemon.manage` +
  `workspace.write` for the host-wide cleanup lane).
- Remove: `workspace.write`; the session re-checks at the feature boundary
  before parsing and the service re-checks before every archive dispatch.
- App-only viewers and limited developer/app grants never inherit either port.
- The host advertises `server_info.features.workspaceCleanup`.

## Tests

Focused files (authoring only; parent-managed execution):

```
app/packages/server/src/features/workspaces/workspace-cleanup/directory-size.test.ts
app/packages/server/src/features/workspaces/workspace-cleanup/scan.test.ts
app/packages/server/src/features/workspaces/workspace-cleanup/service.test.ts
app/packages/server/src/features/workspaces/workspace-cleanup/session.test.ts
app/packages/server/src/features/workspaces/workspace-cleanup/archive-adapter.test.ts
app/packages/protocol/src/workspace-cleanup.test.ts
app/packages/app/src/features/workspaces/workspace-cleanup/model.test.ts
app/packages/app/src/features/workspaces/workspace-cleanup/panel.browser.test.tsx
app/packages/app/src/features/workspaces/workspace-cleanup/host-panel.browser.test.tsx
```

The scan and directory tests use real temporary repositories/files. They never
delete a real workspace: the archive port is a fake in service/adapter tests.

## Validation status (2026-10-20)

Parent unit run `2026-10-20T17-34-55.676Z` found cleanup harness/fixture
mismatches (session authorization shapes, post-commit fence expectations,
exact-scope removal tests, bridge/rebind fixtures). Those are corrected in the
isolated source. Every cleanup suite remains **NEEDS VALIDATION** until the
parent reruns the precise failed suites; no pass is claimed here.

## External acceptance gates

Source and fixtures do not prove installed behavior. Before claiming support,
on a host with a real repository and an owned worktree, verify:

1. A clean, idle, merged worktree is listed; an open terminal, running setup,
   running agent, dirty file, new HEAD, new pin and unmerged branch each protect
   their row.
2. The canonical archive owner rechecks and refuses a row that becomes dirty
   after review.
3. A partial removal keeps later rows running and reports exact results.
4. A disconnected host shows the disconnected state and sends no request.
5. Desktop and compact layouts keep selection, search and sort through refresh,
   and a protected row cannot be selected.
6. No response contains an absolute path or raw Git/archive error.

## Upstream

Includes MIT-licensed behavior, Copyright (c) 2026 Lovecast Inc.
`6ed5a93b084ab1d3425425ae180bf75aa1207b51`. Exact source paths and what was
The parent owns the
global legal notice installation.
