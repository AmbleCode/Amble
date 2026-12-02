# Mobile quick project launcher

> **Status (2026-10-31):** the Quick Launcher UI is removed (owner request): `launcher.tsx`, the
> Settings → Quick launcher section and the mobile grid button no longer exist. Saved
> `amble-quick-launcher-v1` / `amble-quick-launcher-groups-v1` values are kept but hidden. This feature
> still exports default app-target preferences, `MobileAppTargetPicker`, prepared placements and
> preview options used by preview/resume. Sections below describing the launcher grid, folders,
> drag and Settings are historical and no longer user-reachable.

`index.ts` exposes `QuickAppLauncher`, composed by compact product navigation's grid button
alongside Library, Agent and App. Workspace tools remain available from the top bar.
The grid uses the admitted workspace directory and existing host clients. It grants no new
host or project authority. App-only sharing remains a separate destination: apps shared
with this device appear below the project grid in `client-preview`'s `SharedWithYouSection`,
are never grouped or dragged, and open in the app-only viewer.

**Edit apps** reveals the existing custom-app editor for saved launch steps (including
workspace scripts) and links each connected, capable computer to its existing Remote
Desktop app-target settings. These remain separate owners: custom-app definitions are
client-local, while stream-app targets and their permission checks belong to the host.
The built-in whole-desktop entry is not editable. Open App asks the host for live
availability and offers it only after that host reports authorized, ready desktop
access. Offline, denied and missing-setup hosts do not occupy launcher space;
the dedicated Remote Desktop and Settings surfaces still explain those states.

On phones, the App destination has a per-host, client-local default target:
the selected project's preview, the project's native simulator preview, the whole
desktop, or a saved Quick Access app. Project preview remains the default. Native
preview appears only when the host advertises `nativePreviewTabs` and the selected
workspace has a project; choosing it opens or reuses one native preview tab through
the existing simulator owner. In Open app or desktop, its
`ProjectPreviewChoice` dropdown lists the selected workspace's configured
`type: "service"` scripts through `listProjectPreviewOptions`. A valid service port
or advertised HTTP(S) preview proxy URL makes a service eligible. A stopped
configured service with no port or URLs is also eligible: socket/pipe hosts can
allocate its port only after explicit Start. Plain `type: "script"` commands,
running services without endpoints, and explicit invalid/non-HTTP URLs stay out.
These are startup candidates; the existing startup owner still verifies the
assigned port and health. The picker does not inspect endpoint content.
Choosing a service saves the existing host/project device-local default through
`usePreviewDefaultScript`, selects the host's project-preview destination and
closes the sheet. Choosing a destination never starts a service or capture.

The preview dropdown waits for preference hydration and disables selection with
guidance when no project is selected, the computer is offline, workspace data is
loading, no services are configured, or the existing phone platform policy blocks
project preview. The host/workspace key closes an old dropdown when context changes.
Tapping App uses the saved service when it remains configured. A retained tab or
native viewer for another service cannot override that explicit default; native
startup uses the existing exact-service presentation method before opening the
chosen target. The explicit native App launch can replace the existing viewer.
A missing saved Quick Access app or screen still shows recovery instead of
silently opening a different source. Agent navigation stays independent. See the
[preview destination record](../../../../../../docs/implementation/preview-destination-dropdown-20261018.md)
for the retention map and current validation status (2026-10-18).
Saved Quick Access choices render `StreamAppIcon` through remote-app's public
entry, using the host's authenticated PNG metadata and the existing themed
fallback for missing or unreadable icons. The icon sits beside the two text
lines; long labels shrink within the row without hiding it. See the
[mobile icon fix and verification](../../../../../../docs/implementation/mobile-target-icons-20261009.md).
The compact target picker is a chevron inside App in the workspace dock, with the
choice sheet unchanged. The Remote desktop chooser leads with its own title and
keeps Desktop setup and Refresh desktop status in its options menu.

Settings → Quick launcher lets each client choose its own project tiles. The launcher also
links there through Choose projects. Show all projects is the default and includes new prepared
projects automatically; switching an individual project off creates a custom selection. An empty
selection is valid. `preferences.ts` stores validated project identities in client-local
AsyncStorage under `amble-quick-launcher-v1`, retaining custom choices across restarts and
temporary catalog loss. It does not change host configuration or other clients. Rendering
and editing wait for preference hydration. Selection only filters the admitted prepared
catalog; stored keys cannot add launch targets or grant access.

## Groups

Dragging one project tile onto another creates a group, the way a mobile home screen builds
a folder. Dropping a project onto an existing group adds it, and a single tile stands in for
the group at the target's saved position. The grid follows the sidebar's existing persisted
host-qualified project order; creating or joining a group moves the dragged project after the
target so the folder does not jump to the source tile's former position. The group model
and store live in `stores/project-groups-store` and are shared with the desktop sidebar, so both surfaces read
the same grouping. Validated identities persist in AsyncStorage under
`amble-quick-launcher-groups-v1` (the key keeps its launcher name for stored choices).
The existing opt-in **Sync chat and workspace lists** owner also synchronizes named groups
through eligible hosts; unsupported hosts retain local behavior. See the
[sidebar sync record](../../../../../../docs/implementation/sidebar-sync-20261016.md).
Grouping is presentation only: a stored member key still needs a selected, prepared catalog
entry before it can launch, and a group never grants access to another host's project.

Tapping a group opens its folder sheet. There each member stays a launchable tile, carries a
visible remove button, and can be dragged onto a sibling to reorder. Below the members,
explicit targets move a project before a visible top-level project or group, to the end of the
top-level list, into another group, or onto a standalone project to make a new group. Unseen
offline project identities remain in saved order after visible ones. The folder header renames
the group; blank names fall back to `Group`. Removing a member of an unnamed two-project group dissolves it and returns
the survivor to the grid. A named group retains its name and remaining member until explicitly
dissolved, preserving that preference.
Hiding a member from the launcher selection or losing its host hides it from the folder
without deleting the grouping. Groups never contain a project twice, and dragging a project
between groups moves it rather than copying it. A group created from the sidebar menu starts
with one project and grows later. Moving a member into another group retains the source
group's remaining members; a sidebar edge drop out to the top level uses the explicit
removal rule above.

Drag pick-up is a mouse drag on web (dnd-kit) and a long-press drag on device. The launcher
requires a 360 ms hold over another project or group before the drop commits; the lighter
highlight becomes solid when ready. The folder's member reorder and placement targets
do not add that delay. Tiles keep their tap-to-launch behavior; a trailing release after a drag
cannot launch. The web sidebar shares one drag surface across top-level projects and group
members. Its drop hint names the result: **Move above** or **Move below** for top-level
placement; **Hold to create group**, then **Release to create group**, with both project
names for a new group; and **Hold to add to group**, then **Release to add to group**, with
the existing group name when targeting its header or a member. The 360 ms grouping hold
is unchanged. A member-edge drop says **Place in group** and names the group and position;
moving a grouped project to a top-level edge says **Move out of group** and names the
position. These edge drops do not add a hold. Centers that the drop model rejects, including
the same group and whole-group sources, do not offer grouping feedback.
`sidebar/project-group-drag-feedback.ts` derives this description from row identity and
membership, while `project-group-drop-hint.tsx` renders the shared themed backing, icon,
action and detail on web and native. The web target sits above the dimmed dragged row.
The text and icon distinguish the action without relying on highlight color.
Existing group headers can also move as a block. The sidebar has
focusable Move controls: Space picks up or drops, arrows position, and Escape cancels. Group
menus and folder targets remain available without a drag gesture. Settled rows animate on web
unless reduced motion is requested. Web gesture and model tests cover grouping, insertion,
keyboard control and reduced motion. The rendered native sidebar uses the same drop model:
a 300 ms header hold starts a drag, an additional 360 ms hold over a project or group arms
grouping, and edge drops reorder or move members out. It scrolls near the viewport edges,
animates settled rows unless reduced motion is requested, and keeps the group/project menus
as a touch and accessibility alternative. Native gesture interaction and compact-sheet
behavior still need physical-device acceptance. The
[sidebar drop-feedback record](../../../../../../docs/implementation/sidebar-group-drop-feedback-20261022.md)
contains the retention map and current validation status (2026-10-22). Earlier gesture and
layout results below do not qualify the new feedback; affected checks and real themed
desktop/compact inspection remain pending for those inputs.

The note under the grid is a state message, never a footer, so it cannot sit below tiles.
`empty-state.ts` picks it from the visible list, the prepared count and the hydrate state:
prepared-workspace copy only when nothing is prepared, the choose-projects hint when a custom
selection hides prepared projects, and `Loading projects...` until preferences and stored
groups hydrate. Refresh projects and Choose projects stay available in every state.

`index.ts` exposes `QuickLauncherSettings` for Settings composition and the unfiltered
`usePreparedWorkspacePlacements` hook for product navigation. `prepared.ts` owns that shared
catalog subscription, so hiding a launcher tile does not remove the project from Library or
change Studio's target selection. The settings picker uses the existing workspace directory
hook across registered hosts and the existing Settings switch controls.

Only placements with a hydrated workspace and a saved preview/frontend/web/dev service are listed.
The launcher groups them by project identity, showing one tile per project rather than
one per workspace. It prefers a prepared primary checkout and otherwise keeps the
first prepared workspace in the existing order. Different projects with identical
display names remain separate projects.
Saved preview/frontend/web/dev services are preferred, otherwise a single service is used.
Ambiguous or missing configuration is kept out of the grid until it is prepared from the
workspace top bar or Project settings.
iOS and Android launches use `startProjectPreview` for startup and health, then `openRemotePreview`
with the exact host/workspace/service target and normal developer presentation. Running services are
reused. Closing the launcher cancels pending UI work without stopping shared services.
Repeated taps coalesce; failures are sanitized and retryable. Offline hosts are unavailable.
The host daemon must already be reachable; this does not wake a powered-off computer.

Desktop and localhost browser tiles use the same startup/health gate before selecting Studio.
The launcher remains over Studio until its private viewport finishes loading its document.
Workspace navigation preserves the selected Studio tab instead of revealing an attention agent,
and successful launches switch the compact panel from Library to Studio.
Studio is selected again when loading completes. Library navigation remains independent
and opens the user's chosen agent or view without redirecting it to Studio.
Failure and timeout leave the launcher available for retry; cancellation prevents a late close or focus change.
Private session failures reach the launcher even when no browser document was created.
The session clears its transient failure on retry/unmount, and remote payment denial
keeps its actionable explanation instead of waiting for the document timeout.
The selected tile shows a loading indicator while other launches are disabled; failed
startup keeps the launcher open for retry. The grid has two equal-width icon-and-name
tiles per row, leaving the last cell empty for an odd count. `tile.tsx` owns the compact,
unboxed presentation: only the project icon has a backing, uploaded images retain their
original shape, and two-line names plus reserved status space keep loading from moving
the grid. `group-tile.tsx` reuses that footprint and paints up to four member icons, so
grouping never changes the grid rhythm. Only the 64-point icon is a button; the name,
status and surrounding grid space are not launch targets. Hover/press feedback is a theme
highlight above the icon artwork, so opaque images cannot hide it; it does not clip images
or move the hit area. Disabled/loading icons do not highlight. The icon
retains its accessible project name, keyboard activation and existing launch/disabled gates.
Tile chrome uses theme tokens and remains transparent at rest. Other native platforms
use the existing remote-preview adapter after the same readiness gate. Individual phone
home-screen shortcuts are not implemented. Physical phone cold-start, rotation and gesture
acceptance still require device testing.

Verification: launcher sequencing/catalog/group tests, browser drag-onto-target checks for
grouping and drop-target highlight, tile browser checks for icon-only activation at
phone/desktop widths, visible hover/press feedback over uploaded artwork, unboxed layout,
equal phone columns, long names, stable loading geometry, disabled state and keyboard
activation, private-session browser regression, startup tests, app/desktop types, focused
lint and repository verification. Local iPhone build `0.1.2 (8001012)` includes the
icon-only target and feedback and is installed on both testing phones, and predates
grouping. The desktop installation has not been rebuilt with these changes. Physical
interaction acceptance remains separate from installation. `stores/project-groups-store`
tests cover per-client isolation, restart, empty/custom selections, invalid storage, the
group entry builder, merging, dissolving, single-project groups and membership moves. The
sidebar header/menu wiring is covered by its own jsdom tests. The integrated sidebar
real-workspace browser flow completed group creation, a 390px drawer capture, reduced-motion
ungrouping, reload persistence and unchanged workspace selection; Playwright still reports a
Windows temporary-directory/process-tree teardown error after those assertions. Installed-desktop
inspection remains outstanding. The settings browser fixture
covers real switch interactions at 390px and 1024px, with animation scheduling replaced in
the test harness. Installed-phone acceptance remains separate from these source/browser
checks.
