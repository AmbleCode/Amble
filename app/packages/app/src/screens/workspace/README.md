# Workspace composition

`workspace-screen.tsx` composes the existing tab, agent, preview, editor, Git,
sharing and publishing owners. The workspace route retains host-qualified
screens through `workspace-deck-retention.ts`; changing their presentation must
not recreate agent sessions, discard drafts or change host authority.

Workspace recovery sends its host request immediately. Its existing mutation
shows pending feedback for the actual request, without a minimum loading delay
or a wait for animation frames. Failure, retry and disconnect handling retain
their existing owners. See the [runtime responsiveness record](../../../../../../docs/implementation/runtime-speed-20261016.md).

## Beside view

The sidebar workspace context menu (**Open beside on right/left**, wide web layouts
only) opens a second workspace on either side. `workspace-pair-deck.tsx` supplies
the route deck with the second selection to retain, pane order, panes and divider,
so the Amble route keeps its own retention, and accepts a sidebar row dropped on
either deck edge (outer 28%) through `workspace-pair-drop-zone.ts`. On wide web
layouts the row body is the native drag source and reordering moves to a grip
shown over the row's leading edge on hover
(`components/sidebar/workspace-row-drag-handles.tsx`), because dnd-kit's sensor
cancels any native drag started from its own element. Compact layouts and touch
pointers keep Amble's whole-row long-press reorder. `workspace-pair-store.ts` persists its selection, physical side
and preferred left-pane fraction. Existing saved pairs default to equal widths.
Keyboard shortcuts follow the focused workspace.

`workspace-pair-resize.tsx` composes the shared `ResizeHandle`, previews drags in
memory and saves the final proportion on release. Each pane has at least 340px;
a narrower deck shows only the primary workspace while retaining the secondary
workspace and drafts. A temporary width constraint does not overwrite the saved
proportion. The divider supports arrow keys, Home/End for the limits and Enter
for equal widths. Its pointer listeners and cursor are disposed when removed.

`workspace-pair-deck-entry.tsx` reserves native window-control space in the
outer pane headings. Toolbars below them inherit no top-corner reservation.
Those headings use the shared Electron titlebar drag surface. The workspace title
selects its pane by mouse or keyboard and is excluded from window dragging; empty
heading space remains draggable, with 48px reserved even beside a long title.
The secondary workspace's Close beside icon lives in its toolbar, below the
window-control row. The same callback remains available in loading/error headers
and moves to the tab row when focus mode hides the toolbar. Closing the beside
view retains its workspace and drafts through the existing pair-store owner.

## Workspace header

The header follows the selected project's actual capabilities. Commands appear
only for configured scripts; app-preview controls require an app service or
desktop preview. Without scripts, authorized remote computers expose Remote
desktop directly. It opens the existing tab and starts no stream. Git and forge
actions retain the checkout/status and remote-URL owners, including local Git
commits without a GitHub account.

The Play menu ends with one **Open app or desktop** row, and the same row leads the phone's
workspace actions menu (2026-11-24). It opens the destination sheet published by the
product-navigation host and replaces the earlier Views block and the bottom App|Agent dock.
Play shows without scripts, and carries a dot while the app or simulator is open. See the
[record](../../features/navigation/product-navigation/README.md).

`WorkspaceProjectControls` composes command launch and the authorized Remote
Desktop fallback. Preview management stays in More, including for app projects
with configured scripts, so the toolbar keeps one launch control. The app-preview
`capabilities/index.ts` reads existing scoped app metadata for saved built apps
without scripts, only while the route is active, connected and authorized on a
supporting host. Older hosts and failures retain script-derived presentation.
There is no background polling or new launch/sharing authority.

Non-app projects use Share project where scoped Developer invitations are
supported, with the existing execution disclosure and explicit Create action.
Remote/browser connections without that authority omit it. Apps retain Share
app, including saved built apps. Publish is an Explorer tab (2026-11-07), with no
toolbar button and no More entry (2026-12-10): the header's sidebar toggle reaches
it at every width, and a closed tab returns through the Explorer's New tab menu.
Previews opens the app previews sheet from More in wide and compact headers when
the workspace has scripts. Edit scripts is available through Commands and Project
settings, with no duplicate entry in More.
The chooser stays mounted across toolbar changes, hides with an inactive route,
and keeps existing drafts. Compact headers retain their existing native play
owner and More placement.

See the [contextual header record](../../../../../../docs/implementation/contextual-header-20261016.md)
for retained destinations, source/browser evidence and acceptance limits.

The title yields space to the right-aligned More menu and action controls. Header
layout uses the measured row width, including when the explorer or beside pane
reduces it. Wide toolbars follow More, command, editor, Git, Share app
and Explorer. Below 900px, editor, Git and Share app remain reachable in More;
below 600px, Try app uses its existing icon presentation. Simplified and Full
share the workspace/project title, Git controls, command controls/status and
sharing. Both use icon-only More, with app-preview management inside it, without
the Try app or Built apps/status labels. Both expose Publish directly on wide
desktop toolbars and in More below 900px. Both use the same host-supported
destinations and publishing permission checks. Plugin header contributions
remain Full-specific. Compact phone and narrow desktop headers use an
icon-only More button in both modes to preserve title space; its accessible name
is More options. Explorer, native play and host authorization retain their owners.
Mobile Share app is available only in the three-dot More menu in both modes;
its separate header trigger is reserved for wide desktop toolbars.

### Compact scripts and live status (2026-10-18 source integration)

`WorkspaceHeaderMenuMobile` adds `scripts/` pages inside the existing More menu.
Scripts with a running unhealthy service add the shared attention dot and an
accessible status label. Run, Stop, Restart, View terminal, Open service, Copy URL
and route selection remain available through those pages. Share/Publish,
context/review, Git/editor, session bundles and terminal profiles keep their existing
menu owners. `MobilePreviewBar` remains the independent native app-preview control.

The focused workspace acquires `HostRuntimeStore.acquireScriptStatusDemand`, so
script status stays live while the sidebar or agent timeline is not demanding the
directory. Hidden workspaces release that lease. `DirectorySync` fences replies by
subscription lifetime, connection, current demand and exact workspace, and uses the
existing authorized script-list validation. The narrow lease does not grant
filesystem, agent or app-only access.

The adapted `workspace-scripts-button.tsx` remains the desktop owner through
`WorkspaceProjectControls`. It retains diagnosis/fix, output/execution history,
event responsibility, public links, selected commands, private previews and Desktop
controls. The extracted compact actions route per-client service starts through
the existing private viewer or report unsupported capability; they never start a
shared substitute or expose shared open/copy URLs for private services. Service
opens retain the existing Studio callback and script context.
Compact consumers read private-backend policy through the existing UI-free
`features/app-development/app-preview/launch/index.ts` public entry, avoiding the preview UI barrel.

`NewWorkspaceScreen` also uses the extracted `new-workspace/form` pickers while
retaining intent cards, terminal profiles, app-build/preview, empty-workspace,
no-project chat and durable draft/submission owners. Compact Import session is in
the header; wide layouts retain the footer. Optional launch composition avoids
repeating the existing intent/profile controls. Current interface labels are
Simplified and Full; stored `guided`/`developer` values and dated records retain
their existing names.

As of 2026-10-22, New Workspace shows its setup controls directly in both modes,
without the App options disclosure. Project/computer, isolation/branch, start
selection, import and empty-workspace actions retain their existing owners.
Both modes put Create an empty workspace and desktop Import a conversation below
the composer. Compact import retains its header entry.
See the [plain options record](../../../../../../docs/implementation/new-workspace-plain-options-20261022.md).

### Scoped Markdown file and folder opens (2026-10-18)

`AssistantFileLinkResolverProvider` composes inside the existing gated workspace
content/provider boundary. `createInlinePathOpener` uses current file-tab and Files
owners; opening a folder reveals its contents in Explorer. The active document can
supply a more specific relative base. Route or tab changes cancel stale opens.
Detached-panel return, preview controls, workspace tools and independent App/Agent
lifecycles remain composed through their existing owners.

See the internal feature coverage record
for exact source/browser checks and remaining integrated/native acceptance.
The receiving App/config/Server/Desktop type checks and architecture gate pass.
Actual source screenshots cover only an empty Library at 1200/390 CSS pixels;
they do not verify the connected scripts, form, preview or menu workflows above.

See the [shared header record](../../../../../../docs/implementation/shared-workspace-header-20261017.md)
for the retention map and verification limits.

The [Full toolbar restoration record](../../../../../../docs/implementation/full-toolbar-20261019.md)
supersedes the shared-label and Publish placement from that earlier record.
The [header order record](../../../../../../docs/implementation/header-order-20261020.md)
sets the latest wide-toolbar order and restores the editor picker before Git.

### Native play chooser placement (2026-10-11)

The existing native `MobilePreviewBar` play chooser leads the top-right tab,
More and Explorer action group through `CompactWorkspaceHeader`'s optional
`previewControl`. It is removed from the separate supporting row; Developer
plugin and supporting actions remain below the header.

The native indicator retains choice/default selection, busy and error feedback,
offline/reconnection handling, permission checks and platform gates. This move
adds no play state or authority and starts nothing automatically. The existing
play entry remains native-only; compact web gains no new capability.
Validation is pending in the receiving workspace. This candidate note claims
no source, browser or native artifact acceptance.

## Verification

The new-tab start list omits GitHub, Diff and Files. Their existing Git/Explorer
entry points and keyboard targets remain available; the full launch catalog
continues to own shortcuts. Agent, Terminal, Browser, Preview, Remote Desktop,
terminal profiles and plugin panels keep their existing launch and capability
owners. `e2e/browser/empty-pane-keyboard.spec.ts` verifies the shortened list and
arrow-key launch behavior. See the [start-list record](../../../../../../docs/implementation/new-tab-list-20261019.md).

- `workspace-pair-store.test.ts`: saved proportions, old saved pairs and malformed
  width recovery without losing the selected workspace.
- `workspace-pair-deck-entry.browser.test.tsx`: pane geometry, keyboard and pointer
  resizing, minimum widths, focus, hidden drafts and disposal during a drag.
- `e2e/browser/workspace-beside-resize.spec.ts`: actual workspace composition,
  resizing, action reachability, narrow/wide transitions, swapping sides and reload.
- `e2e/browser/workspace-header-controls.spec.ts`: Developer and Guided controls
  with a dirty checkout, plus compact publishing and menu access.

## Guided source review (v0.1.6 source)

Workspace More accepts the existing scoped `onReviewChanges` callback, available
in wide and compact Guided headers. Try app stays primary; source review uses the
same Explorer changes owner and does not alter drafts or pane preferences. The
menu's callback cases are prepared. New workspace creation puts project/computer,
isolation/branch and alternate launch tools in retained App options once setup is
complete; required setup, errors and explicitly selected non-Chat intents remain
visible. `intent=new-app` is an explicit Chat start without changing saved terminal
preferences. See the [Guided record](../../../../../../docs/implementation/guided-beginner-experience-v017-20261004.md)
for pending integrated checks.
