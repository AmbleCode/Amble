# Workspace board panel

## Local tasks

**New task** opens an inline title/description composer in Unassigned or the
chosen lane. Local tasks persist on the selected host before any workspace
exists; no account or tracker is required. `workspaceBoardLocalTasks` gates the
additive `includeLocalTasks` request fields. Older hosts keep their original
workspace-only requests and responses and show the local-task availability
message.

Close retains the task draft. Discard draft explicitly clears it. New-task and
existing-task edit drafts are separate, retained per project/model, and survive
refresh, host/project navigation and revision conflicts. Invalid partial input
does not submit an older value. A successful save only clears the submitted
draft when newer typing has not replaced it. Local tasks offer status, ordering,
edit, confirmed delete, and explicit linking to an authorized existing workspace.
Local task workspace creation is deferred; the canonical New Workspace owner
remains available elsewhere.

`projection.ts` renders each task with its workspace controls and omits that
workspace's duplicate standalone card. Existing workspace status and notes
remain manual. Board/List presentation shares the same model and retained drafts.

| Retained behavior                               | Entry point / owner                    |
| ----------------------------------------------- | -------------------------------------- |
| Local-first planning                            | Host board local-task actions          |
| Custom columns, ordering, nonempty reassignment | Existing board model and lane controls |
| Workspace Open, notes and manual planning       | Workspace controls inside linked task  |
| Grants and older hosts                          | Existing host/Session boundaries       |

Import `HostWorkspaceBoardPanel` for a route, or `WorkspaceBoardPanel` with a
model for an embedded/test surface. `createWorkspaceBoardModel` is the plain
TypeScript owner; the host adapter supplies the current client, grants, directory
and navigation.

## Composition

- `HostWorkspaceBoardPanel({ serverId, projectId, workspaceId?, active? })` reads
  the existing host runtime, server capabilities, project map and authorized
  workspace directory. It never starts an agent, lists files or runs a terminal.
- `WorkspaceBoardHostModels` retains one model per computer, so switching routes or
  projects preserves drafts. Wrap retained routes in
  `WorkspaceBoardHostModelsProvider` when their content unmounts.
- The model requests through `WorkspaceBoardPorts.request`. Root adds
  `DaemonClient.workspaceBoard(request)`; the adapter checks current developer
  access, online state, client identity and generation before and after a request.
- Card open uses `navigateToWorkspace`; the route remains the navigation owner.
- App-only viewers receive the existing developer-access message. Host denial is
  still mandatory.

## Board behavior

Each lane is a project-scoped column; the leading **Unassigned** lane is synthetic.
An unassigned card keeps its stored progress note with a null column id, so moving
back to Unassigned never silently discards the note. A card has a status select,
Move up/Move down, a short progress note and Open. Column actions are explicit
Rename, Move left/right and Delete. Deleting a non-empty status requires choosing
another status in the same panel. No action relies on pointer drag, hover or color.

The board shows only manual planning state. Agent activity, running scripts, test
results and task execution remain with their existing owners. A card in **Done**
does not assert that any of them completed.

Status and progress edits are stored on the host with `expectedRevision`. A
conflict adopts the host snapshot, reports the conflict code and keeps the local
draft; the next save starts from the new revision. Comments and column-name drafts
live in the model so a hidden/retained panel does not lose them.

## Retention map

| Existing capability                              | Destination                               |
| ------------------------------------------------ | ----------------------------------------- |
| Authorized workspace directory and project scope | `HostWorkspaceBoardPanel` inputs only     |
| Card open / workspace navigation                 | Existing `navigateToWorkspace`            |
| Agent/terminal/script lifecycle                  | Untouched; never called                   |
| Progress notes and column names                  | Model drafts, then host board card/column |
| Status/column changes                            | `workspaceBoard` RPC, revision guarded    |
| Local task linking and deletion                  | Host board actions; existing review owner |
| Compact layout                                   | Stacked lanes, same controls              |
