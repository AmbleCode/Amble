# Workspace board

Manual, per-project workflow state for workspaces and standalone local tasks. This feature is a
presentation and persistence owner, not an agent or test owner.

## Host model

`createWorkspaceBoardService` owns one host-shared service. Boards persist to
`$PASEO_HOME/workspace-board/state.json` through the existing private atomic
writer. Each project record holds ordered columns, assigned cards with a
per-column rank, a short progress comment and a revision. The file is bounded
(500 project boards, 4,000 workspace cards and local tasks combined, 8 MiB read/write limit). Corrupt or oversized storage
fails closed as `WORKSPACE_BOARD_UNAVAILABLE`; it is never replaced silently.

A workspace with no card is **Unassigned**. Clearing a card's status stores a card
with a null column id so its progress note survives, rather than deleting it.
The board never assigns a workspace just because it was created. Columns are user-authored; deleting a column with
cards requires an explicit `reassignTo` target. Renaming onto an existing name is
rejected rather than merged. Reordering is stable because ranks are derived from
the stored array after every write.

Every mutation carries `expectedRevision`. A stale revision returns
`WORKSPACE_BOARD_CONFLICT` with the current snapshot so the client can refresh and
keep its draft. One service queue serializes mutations across sessions. Reads use
the existing workspace directory source; archived or foreign-project workspaces
are never returned and cannot be assigned.

The board state is deliberately independent of agent activity, terminal state,
scripts and test results. No action here completes an agent, turn, task or test.
Card membership and progress comments are planning data only.

## Standalone local tasks

Local tasks need no account, tracker connection or workspace. The host generates
their stable IDs and persists title, description, column, per-lane rank, optional
workspace link and creation/update timestamps in the board. Version 1 storage
without `localTasks` loads as an empty task list. Legacy column/card writes retain
local task data. A column containing only tasks still requires explicit
reassignment before deletion.

`createLocalTask`, `updateLocalTask` and `deleteLocalTask` use the existing board
revision guard and serialization queue. Title is required (200 characters),
description is optional (4,000 characters), and null status is Unassigned.
Changing a local task's lane never calls a provider. Linking through
`updateLocalTask.workspaceId` requires current access to an existing workspace in
the same project. A missing, moved, archived or unauthorized workspace clears only
the outgoing link; the local task survives. Explicit unlink writes null. Deleting
a task never deletes or stops its workspace.

Gate new clients on `features.workspaceBoardLocalTasks === true` and send
`includeLocalTasks: true` on their board actions. New local-task actions imply this
opt-in. Only opted-in snapshots contain `localTasksAvailable` and `localTasks`,
including conflict snapshots. Preexisting requests retain the strict legacy wire
shape, so old clients continue to use their board workflows. Older hosts omit the
capability, and new task creation remains unavailable there. The local task array
has its own lane order; it does not change existing workspace-card ranks.

## Authority

`createWorkspaceBoardSession(service, () => authority)` must be composed per
connection with current assertions, after authentication. The authority must:

- reject app-only viewers (`assertDeveloper`), and recheck after awaits;
- check the project (`assertProject`);
- check exact project membership of the workspace (`assertWorkspace`);
- provide `assertCurrent(projectId, workspaceId?)` as the final synchronous fence
  before persistence and before any project response leaves the host. The service
  also calls it after awaited directory work, so a revoked grant or queued scope
  change cannot commit. `assertCurrent` is optional only for isolated tests.

The service also resolves the workspace through the injected host directory
source and rejects archived records. UI visibility is not authorization.
Outgoing local-task links are checked against current workspace authority and a
final synchronous per-link fence, including error snapshots used for conflict
recovery.

## Entry points

Import `index.ts`. `createWorkspaceBoardSession` is the session adapter.
`WorkspaceBoardStore` and the service are host-shared. No timers, listeners or
processes are started by import.

See [INTEGRATION.md](INTEGRATION.md) for exact production wiring and
`legal/third-party-notices.txt` (Copyright (c) 2026 Lovecast Inc., MIT).
