# Workspace environment panel

Public entry: `index.ts`. `WorkspaceEnvironmentsPanel` composes the existing settings,
form input, button, badge and confirmation primitives. It shows project/computer/workspace
scope, a plain JSON recipe editor, per-command review and persisted runtime controls.
`WorkspaceEnvironmentsModel` owns the retained draft, request state and unknown-delivery
recovery. It performs no provider execution, pairing or credential mutation directly.

Wrap the persistent host stack once in public `WorkspaceEnvironmentsHostModelsProvider`.
It owns model cache lifetime, host removal disposal, and revocation fencing. No model or
component port lives in a module-global cache. Revocation clears loaded source and review
while preserving the user's dirty draft for an authorized regrant; host removal disposes
the model. Hidden/unmounted panel ports are detached.

`HostWorkspaceEnvironmentsPanel({serverId,projectId,workspaceId,active?})` is the production
composition for the parent workspace tools route. It binds the current client method and
feature flag, requires explicit `daemon.manage` and `workspace.write`, verifies current scope,
and combines `active` with inherited `useRetainedPanelActive`. Its retained wrapper keeps
editor/form drafts mounted while hidden and fences all requests. Disconnected,
unsupported, denied and unavailable workspace states remain distinct. Saved connections
resolve through the current client registry; SSH opens the existing form prefilled with an
origin fence. Only that form's explicit action starts its existing connection owner. A
connected target offers explicit **Open environment workspace**, using the existing remote
workspace owner and a stable idempotency key. Navigation waits for a confirmed result and
refuses late replies after hiding, scope changes or access loss.

Retain one model per host/project/workspace and invoke `refresh()` once on creation.
Hidden retained panels must call `setActive(false)`; revealing them calls `setActive(true)`.
Connection changes use `setConnected`. Dispose only when permanently discarding the model.
Late responses cannot replace another scope's draft or open its connection. Refresh and
reconnection preserve dirty edits; Reload recipe file uses the existing discard confirmation.
Invalid JSON does not submit an earlier valid value. Editing invalidates the displayed review.

Review does not run a command. Run reviewed command submits the exact review ID with a
stable operation ID; a lost response offers Refresh and never automatically submits another
Create. Destroy retains the shared destructive confirmation. Unknown state offers reviewed
provider reconciliation and destroy with the host's retained recipe snapshot.

If Refresh finds no runtime after an unconfirmed delivery, explicit **Retry reviewed command
delivery** reuses the original review and operation IDs. A definitive host rejection clears
that uncertain delivery so a fresh review can be requested. No replacement operation is
automatically created. Host composition injects the existing Expo UUID owner for native
operation IDs instead of relying on a browser-only global.

`openConnection(target: EnvironmentConnectTarget)` is injected by the existing connection
owner. Amble targets reference a saved connection. SSH targets prefill the existing form and
retain authentication/host-key review. Neither provisioning nor displaying the panel connects
automatically. The host returns the descriptor only for explicit authorized Connect requests.

Host ports, recipe protocol, retention map, source attribution and exact parent-owned wiring:
[server feature README](../../../../server/src/features/workspaces/workspace-environments/README.md)
and [integration contract](../../../../server/src/features/workspaces/workspace-environments/INTEGRATION.md).
This is a late candidate excluded from the current Stage2/test build. Capability advertising,
shared navigation and integrated source-preview acceptance remain with the coordinator.
