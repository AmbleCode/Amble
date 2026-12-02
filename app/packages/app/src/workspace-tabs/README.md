# Workspace tabs

## Add menu

The + menus omit GitHub, Diff and Files. Their existing keyboard shortcuts
(Ctrl/Cmd+Shift+H, Ctrl/Cmd+Shift+G and Ctrl/Cmd+Shift+E) still open the same
scoped destinations. Explorer and the new-tab panel retain their existing
actions. The launcher filters these entries only for its `menu` surface;
shortcut dispatch, saved layouts, drafts and host authorization are unchanged.

## Pinned chat restoration

The public `usePinnedAgentRestoration` hook protects unknown pinned chats while
the saved computer verifies their agent/workspace identity. The active directory
excludes history, so absence there alone cannot close a saved historical chat.
Confirmed missing/foreign targets lose their original local tabs; offline and
permission failures retain selection and existing conversation recovery. Late
responses cannot change another workspace, connection or a closed/replaced tab.
Layout storage and host authority retain their existing owners. See
[the restoration record](../../../../../docs/implementation/chat-restoration-20261014.md)
and the adjacent restoration unit/browser suites.

## Detached windows

`index.ts` exposes the desktop panel handoff and its return controls. These are
windows of the existing Electron application, connected to existing hosts.
Detached windows do not start a managed daemon, initialize cross-host agent
bridging, synchronize account tab lists, restore app previews or show the Library
sidebar. Their window-local layout and browser index use session storage.

Detached windows have a dedicated top title bar, separate from their tab list.
Its single **Reattach** button uses the workspace's existing return action through
the app's portal host. The desktop tab row and compact header have no duplicate
return action; only the visible detached workspace mounts the control.
It reuses `TitlebarDragRegion` for native window movement and
`WindowChromeSafeArea` for caption-control clearance. A reserved blank area stays
available when names are long or tabs overflow. The content region below the bar
does not reserve caption space again; tabs, reattachment and composer controls
retain their ordinary pointer behavior. The bar remains at the top on compact
desktop windows and while workspace content is loading or unavailable.

The existing workspace panel owners still render the detached tab. The tab list
and Explorer rail show a window-move icon beside **Move to new window**. The tab
list can add other panels through its normal New tab menu. Directory reconciliation
keeps existing panels current without automatically importing other chats or
standalone terminals; Guided does not create its default split here. The window they
left does not reopen them either; see
[detached window tabs](../features/detached-window-tabs/README.md).

**Reattach** in the top bar returns the current tab list to the originating window.
Main owns that window relationship and refuses other callers, workspaces and
completion tokens. The receiver merges exact tab identities/state into its layout
and clears local moved-chat exclusions without publishing a shared chat open or
close. An original pane/index is reused when available; added panels use the
current main pane. Closing the detached window after receipt does not stop agents
or terminals. Failed returns keep the detached window and restore removed tabs.

Desktop mouse drags use the OS tab drag session between existing windows. Drop on
another tab strip for the same host/workspace to choose its pane and insertion
position; either the original or another detached window can receive it. Main
issues a short-lived source token and binds the destination only when that window
accepts the drop. File/preview resources and composer drafts use the existing
handoff owners. Within a window, dragging retains reordering, moving to another
pane and splitting at a pane edge. Touch and keyboard retain the existing sensors.

Recognized native tab start, hover and drop events have one document listener
owner, including when retained workspace presentations overlap. A successful
cross-window drop cannot submit a duplicate request and show a failure afterward.
Actual IPC denials still use the existing failure feedback and rollback owners.

Return receipts travel through trusted main-window IPC when available, with the
existing BroadcastChannel receipt retained for older bridges. A receiving renderer
announces its listener after mounting so main can replay a pending return. Duplicate
notifications cannot import the same transaction twice. Detached windows also
mount this listener so they can receive tabs without a new-window startup.

File drafts use their existing persistence owner. Composer drafts are flushed
before either handoff; exact scoped records also refresh the receiving renderer
without overwriting a newer local composer edit. A cancelled return cannot commit
a late layout response. Browser/Remote Desktop viewers remount and can briefly
reconnect. Private preview leases are rebound by main before source viewers
unmount, with ownership rollback on failure. Native preview tabs retain their
existing window owner; save nontransferable edits and close native previews before
returning the whole tab list. A closed original window cannot receive panels.

Verification: `detach.test.ts`, `detach-chat-sync.test.ts`, navigation bootstrap
tests, desktop `features/navigation/detached-panels/index.test.ts`, and the real workspace
browser spec `e2e/browser/detached-panels.spec.ts`. The browser spec substitutes
Electron window IPC and uses the existing isolated mock-provider test host. It
does not prove installed Electron guest reparenting or physical-device behavior.
Desktop `e2e/workspace-titlebar-drag.spec.ts` checks the real renderer in an
isolated hidden Electron window: Windows native hit testing distinguishes the
top caption from interactive controls at desktop and compact widths.

The October 17 transfer/drag changes are **awaiting final validation** under the
central build resource lane. `e2e/browser/window-tab-drag.spec.ts` adds both-way
tab/draft transfer with substituted window IPC; it does not prove an installed
Electron OS drag across windows. Current attempts and limits are in
[the transfer record](../../../../../docs/implementation/detached-tab-transfer-20261017.md).

## Native grid split repair (October 18, 2026)

Native tab dragover/drop listeners claim only workspace-tab payloads in document
capture, before chat file-drop and terminal content handlers. File attachments
keep their existing owner. Local edge hover returns the existing split-preview
state to workspace composition and `SplitContainer`; drop uses the existing
layout store. Focus mode and Explorer do not create new splits.

The adjacent `window-drag.browser.test.tsx` covers two/three/four panes, all five
preview positions, cancellation, reorder/merge, file attachments, foreign
workspace rejection and incoming-window handoff. Source/browser evidence and
installed-runtime limits are in
[the repair record](../../../../../docs/implementation/tab-grid-split-20261018.md).

## Splitting over running previews (October 19, 2026)

Native workspace-tab drags temporarily place pane-content drop targets in the
shared overlay plane above resident browser guests. Tab strips retain ordinary
reordering. Targets resolve back to the original scoped pane, retaining existing
layout, placement and transfer checks. Drop feedback shares `SplitDropPreview`
with the sensor-driven zones. `SplitContainer` composes the same surface for
pointer/keyboard dragging, including Native Preview's window-local tabs.
Preview documents, app input and panel state stay
with their existing owners; cancellation and disposal restore guest interaction.
Ordinary OS file/text drags do not activate the temporary surface. Explorer's
existing scoped workspace-file payload activates edge-only targets through
`useWorkspaceFileSplitDragging`: drop on an edge to open the existing file viewer
beside that pane. PDF/image/source and other files use the same format owners;
an already open file retains its tab identity/state. The center stays transparent
for chat attachment drops. Same-workspace paths, main-pane placement, split layout
and focus-mode restrictions are checked before opening. See the
[repair record](../../../../../docs/implementation/preview-tab-split-20261019.md).

## Restart recovery and drag cleanup (October 18, 2026)

Detached layouts and sanitized browser records keep a durable recovery copy as
their existing session stores change. The existing return listener restores
closed-window copies into their scoped main-window tab lists after hydration.
Main identifies still-live detached windows through the optional, app-authorized
activeDetachedTabs bridge. Their state stays with them. Copies are consumed only
after both existing persistence owners commit; failures remain retryable.

Native tab-row highlights clear on captured drag leave/end, Escape, focus loss
and ordinary pointer movement with no button pressed. Blur clears presentation
without cancelling a cross-window transfer. Existing file, split and handoff
owners remain in place. See the
[recovery record](../../../../../docs/implementation/detached-recovery-20261018.md)
for checks, privacy retention and installed-runtime limits.
