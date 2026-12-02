# Developer workspace navigation

## Open app or desktop (2026-11-24, replaces the Views block of 2026-11-21)

The phone's bottom App|Agent dock is gone (`developer-destinations.tsx` is deleted, and the
composer owns the bottom inset). The menus carry one row, **Open app or desktop**, instead of
separate App, Native Preview and Remote Desktop rows. It opens the destination sheet
(`MobileAppTargetPicker`), which lists the project preview, Native preview, Whole desktop and
Quick Access apps. Choosing a destination saves it and opens it, so the sheet no longer needs a
second tap on an App row.

The row is the first item of the phone's workspace actions menu and the last item of the Play
menu (the wide Play menu and the phone's "Choose app" sheet). Play shows on phones even when the
project has no scripts, and its icon carries an accent dot while the app or simulator is open.

`MobileProductNavigation` stays mounted on the Studio/Agent route and keeps the startup, resume,
cancellation and destination-sheet lifecycle from `studio-startup.ts`. It publishes its actions
to `view-actions-store.ts`; `views-menu-section.tsx` reads that store. A destination chosen in the sheet is queued with `requestOpen(target)`; the host opens it in the
effect after the render that carries the saved choice and the saved project preview, so a new
preview never opens the previous one. A Native preview choice opens the simulator tab, and the rest
keep the earlier App behavior (project preview, whole desktop or a saved app). Native preview stays unavailable when the host lacks
`nativePreviewTabs` or the workspace has no project. Remote Desktop's tab owner, consent and plan
checks are unchanged; the wide toolbar's Remote Desktop button and the fallback Play row when no
views host is published still open it directly.

## Compact Add project spacing (2026-10-22)

The footer uses `SidebarAddProject` with `inFooter` to remove the standalone
action's surrounding padding. Its growing column uses all space remaining beside
the fixed utility controls, without an extra trailing inset. Standalone desktop
placement and the existing Add project callback, dialog, host permissions and
utility actions retain their owners. The sidebar footer browser case checks a
single-line label at 320px and 390px, with utilities visible and dialog recovery
retained. See the [spacing record](../../../../../../docs/implementation/sidebar-add-project-space-20261022.md)
for verification status.

## Sidebar purpose tooltips and disabled shortcut (2026-10-22)

Latest owner clarification: keep the trailing three-dot **Customize sidebar**
shortcut off for now. `SidebarCustomizeButton` defaults `enabled` to `false`, so
normal Full and Simplified navigation omit it, including empty and compact
layouts. The retained enabled implementation centers the shortcut and reveals
Appearance > Sidebar. This is an implementation switch for later enabling;
Settings > Appearance > Sidebar remains the current customization entry point.

Purpose tooltips explain the builtin destinations, plugin entries and sidebar
utility controls through the existing row and tooltip owners. Their 19 shared
strings are translated in all ten locales. Desktop hover and keyboard focus
reveal the descriptions; native and compact layouts retain the tooltip primitive's
disabled mobile default, so tapping keeps its existing action.

Accessible names, real counts, saved order/visibility, routes, callbacks, drafts
and host permissions retain their owners. Current input-bound component, routed
and visual results are recorded in the
[sidebar validation record](../../../../../../docs/implementation/sidebar-defaults-shortcut-20261022.md);
shared global and installed-device acceptance retain their separate owners.
See also the [tooltip retention record](../../../../../../docs/implementation/sidebar-purpose-tooltips-20261022.md).

## Customize destination (2026-10-22)

The labeled **Customize** sidebar row opens `/customize`, with Skills, Plugins,
Integrations and Extensions composing their existing owners. Full and Simplified,
including compact navigation, use the shared resolved rows. The new `customize`
ID is hidden in fresh defaults, retaining Search, New, Projects, Artifacts,
Scheduled and Song. Settings > Appearance > Sidebar can enable and reorder
Customize. Existing saved/legacy preferences
without the ID receive an appended visible row; explicit saved order and
visibility remain intact.

The trailing icon-only **Customize sidebar** shortcut (`sidebar-customize`) is
temporarily disabled by the later owner clarification above. Its retained enabled
implementation reveals those Appearance controls. The destination uses the distinct
`sidebar-customize-destination` test ID. Existing Settings routes remain available.
The new screen retains visited tabs and computer-specific drafts while mounted and passes its
focus/selection visibility to its children. Extensions can browse public metadata
without a saved computer; other tabs offer explicit Connect. Native Plugins keeps
its existing platform restriction. Scoped source format/lint passed; heavy
functional, type, browser, architecture and live checks remain pending during
the shared release reservation. See the
[composition and retention record](../../../../../../docs/implementation/customize-20261022.md).

## Sidebar defaults and customization (2026-10-22)

Fresh settings show Search, New, Projects, Artifacts, Scheduled and Song. The
later owner clarification temporarily disables the icon-only Customize sidebar
shortcut in both interfaces. Settings > Appearance > Sidebar retains visibility
and ordering controls, with saved layouts and availability gates owned by their
existing features. The [earlier shortcut record](../../../../../../docs/implementation/sidebar-defaults-shortcut-20261022.md)
retains its historical implementation and validation status; the current switch
is recorded above.

## Projects name (2026-10-22)

The former Library destination is now **Projects**, including translated sidebar
and compact-header labels, sidebar customization/search and help directions.
The route remains `/open-project`; the `library` sidebar ID and saved ordering,
visibility, selection and drafts retain their existing owners. Earlier Library
references describe that same destination. See the
[rename record](../../../../../../docs/implementation/projects-rename-20261022.md).

## Selected chat on restart (2026-10-14)

Startup retains the existing saved host/workspace route and focused layout tab.
Unknown pinned history waits for its saved computer's detail verification rather
than treating absence from the active-chat directory as a foreign chat. Explicit
chat links use the same owner, and missing/foreign targets are still rejected.
See [the restoration record](../../../../../../docs/implementation/chat-restoration-20261014.md)
for retention, verification and installed-device limits.

## Agent chat side menus (2026-10-14)

In compact agent chat, pull inward from the left to open Library/side menu
(`agent-list`), or from the right to open Explorer (`file-explorer`).
`CompactExplorerSidebarHost` uses the existing semantic Explorer opener even when
a native preview is available. Gesture blockers, chrome reservations, revision
checks, retained panels and host grants keep their existing owners. The App/Desktop
dock and preview's return to Agent remain available through their existing controls.
See the [routing and verification record](../../../../../../docs/implementation/mobile-chat-edge-menus-20261014.md).

## Agent, Desktop and preview gestures (2026-10-05)

The existing App/Desktop–Agent dock accepts a rightward swipe from Agent to the
chosen viewer and a leftward swipe back to the existing Agent or draft. The
gesture wraps navigation chrome, leaving interior app/desktop gestures with the
viewer. Taps retain their existing owners. `resume-view.ts` resumes retained
native desktop, the exact native project preview or the existing workspace app
tab. An expired/missing viewer opens its existing chooser or tools; a swipe does
not start capture, choose a different service or create an agent.

Native simulator preview tabs keep their reservation identity and the dock's
return path. Web project previews keep their own header return controls. Requests
are fenced to their host/workspace/target, and repeated pending swipes or late
fallbacks cannot alter a newer view. Saved Quick Access streams retain their
distinct route-owned disposal. See the
[integration and retention record](../../../../../../docs/implementation/agent-view-switching-20261005.md).

First launch now enters Library without a setup guide. Existing workspace selection
still restores through its host boundary; saved app-only native connections enter
their restricted viewer. Connect is an explicit Library/Settings action. Legacy
`/welcome?manage=1` connection recovery remains reachable, and `/onboarding` retains
old bookmarks and account returns as a compatibility alias. See the
[retention record](../../../../../../docs/implementation/onboarding-removal-20261001.md).

## Phone connection recovery

The compact **Choose a computer** sheet has an explicit **Refresh computers**
icon in its header. It refreshes the shared nearby discovery cache where supported,
then checks every saved computer through HostRuntime. An online relay connection
reopens through the existing pinned LAN-first transport selection; a healthy local
connection keeps its client and receives a liveness check. The status still reports
the actual admitted route, so an unreachable LAN correctly remains Remote.
Refresh never enrolls discovered computers or changes host selection. Busy, partial
failure and blocked-discovery states remain visible; closing the sheet retires its
pending UI work. See the [retention and verification record](../../../../../../docs/implementation/computer-refresh-20261002.md).

Owner request (2026-10-14): remove the bottom shell connection strip. Chat keeps
its existing top `TimelineSyncStatus` toast and spinner for **Reconnecting to host**
and **Updating messages**. On native phones the workspace header floats over chat;
the toast now uses that header's measured `StreamTopOverlayProvider` inset so it
appears below the header. Previously its fixed panel-top position could sit behind
the header. This removes the global checking display outside chat; foreground
checks still run, and the chat toast does not display their `isCheckingConnection`
state. A browser check simulating the native floating header is pending; ordinary
compact-web captures do not establish native placement or installed-phone delivery.

Library retains its computer-scoped failure notices, **Retry**, **Review connections**
and **Details**, with actions selected by the existing error catalogue. Retry runs
the runtime's probe cycle; Review connections opens that computer's Settings >
Connections, and Details opens its host details. Settings > Connections and the
computer picker's Refresh computers remain reachable through their existing owners.
The existing runtime owns retries, saved routes, authentication and denial/update
handling. App-only surfaces keep their restricted owners.

Library's initial offline/error notices and attention counts remain quiet for the
runtime's first 15-second connection grace period. Successful admission ends that
period early; screen mounting and host selection do not restart it. See the
[startup warning record](../../../../../../docs/implementation/startup-connection-warnings-20261013.md)
for the grace-period change, and the
[connection-indicator record](../../../../../../docs/implementation/connection-indicator-20261014.md)
for this later removal, retained entry points and verification status.

Foreground checks expose `isCheckingConnection` in the runtime snapshot while
retaining the online session and its data. Timed-out handshakes and checks use
wall-clock deadlines on resume, so suspended timers cannot leave them stuck.
See [the recovery record](../../../../../../docs/implementation/mobile-resume-20260929.md)
for the retention map, regression coverage and physical-iPhone limitation.

## Workspace controls

For v0.1.6, the workspace toolbar ends with Share app, then Publish where available,
then the Explorer toggle at the far right, after the editor and Git controls.
Share uses the same responsive control height, horizontal padding and label typography
as Publish. Guided keeps its existing
Share eligibility and hides Publish; compact layouts retain their existing controls.

The workspace toolbar ends with Share app, then Publish where available, after the
editor, Git and compact explorer controls. Share uses the same responsive control
height, horizontal padding and label typography as Publish. Guided keeps its existing
Share eligibility and local Publish owner; compact layouts retain their existing controls.
Guided compact tools now put Review changes before the Development tools disclosure.
Developer keeps Changes in its existing Development group. Both delegate to the
same scoped Explorer and preserve drafts, layout preferences and return paths.
The share invitation and publishing sheet owners, permissions and drafts are unchanged.

The 2026-10-01 reorder moves the existing header toggle after Share and Publish;
the open Explorer rail, focus-mode toggle and keyboard shortcut retain their owners.
The early missing-tool failures are historical. Later shared-header and sidebar
validation passed 21 focused cases and three real-app browser scenarios, with
desktop/compact screenshots inspected. Use the
[sidebar retention and verification record](../../../../../../docs/implementation/sidebar-controls-20261001.md)
for that evidence's scope. The focused Windows native titlebar attempt on
2026-10-02 stopped before assertions at the existing 300-second Metro warmup
limit; renderer readiness and a new focused run remain required. Current
combined-tree verification is tracked in the
[documentation finalization record](../../../../../../docs/implementation/documentation-finalization-20261002.md).

The developer workspace keeps an App-left, Agent-right dock. A saved whole-desktop target
labels the first tab Desktop with a desktop icon before consent; other targets label it App.
App resumes the retained
native viewer or focuses the existing compact-web Studio tab before considering startup.
A valid saved project-preview choice resumes only that service. A saved Native preview
target focuses the workspace's retained simulator tab, or reserves one through the
existing native preview tab owner; it never starts the web viewer instead. Compact-web
tabs and Agent drafts stay intact; an explicit native App launch may replace the
previous native viewer when opening a different service.
The App destination sheet offers a preview dropdown scoped to the selected workspace,
excluding terminal-only script commands, plus a Native preview choice when the host
supports independent native previews. See the
[dropdown record](../../../../../../docs/implementation/preview-destination-dropdown-20261018.md).
The compact App target picker is an accessible chevron within the App half of that dock;
its current target is announced without adding a second caption below the tab. Selected
icons and labels share the same tinted pill treatment. The workspace
header keeps only the preview service control.
Agent returns to the selected conversation or draft. The dock steps aside while the composer's
keyboard is open: both it and the composer track the same keyboard-shift edge, so keeping it
visible put the App/Agent buttons over the text box. Dismissing the keyboard restores it. It
never creates a second composer or agent.
Desktop retains its app-left/agent-right split and existing pane focus shortcuts.
Library is reachable through the workspace's sidebar control and sidebar Library row.
All projects is in the mobile workspace header beside the service chooser.

## Application sidebar

Fresh installations persist Search, New, Projects, Artifacts, Scheduled and Song
in that order. Activity, History and Customize start hidden and remain available
through Appearance's sidebar controls. Existing settings, including an empty
saved preference list or a legacy settings blob, retain their prior layout.
`hooks/use-settings/storage.ts` owns first-install initialization; the existing
sidebar resolver owns subsequent ordering, visibility and plugin contributions.
Simplified includes the same configured destinations through their existing
actions as Full. See the [current retention and verification record](../../../../../../docs/implementation/sidebar-defaults-shortcut-20261022.md).

Workspace computer badges use the host's last reported Windows, macOS or Linux
mark beside its name through `hosts/appearance` and `hosts/host-badge`. Computers
without platform metadata retain the generic server icon. Host identity colors,
name/icon/hidden preferences, multi-computer visibility and workspace navigation
keep their existing owners. App/desktop type checking, architecture checks and
the responsive sidebar browser scenario pass for the 2026-10-03 icon change.
The related unit run passes 25 cases and reports one existing hostname expectation
mismatch (`WORKSTN-7K2Q9D4` versus `WORKSTN 7K2Q9D4`). Repository verification
stops on 11 unrelated marketing formatting issues.
Desktop and compact browser captures were inspected, but their single-computer
fixture hides workspace badges. A separate two-computer OS-mark capture was
blocked before rendering by concurrent daemon startup failure:
`providerInstallation.startAutomaticUpdates is not a function`. Badge appearance
and installed-device acceptance remain unverified.

Project reordering constrains the dragged row horizontally to the project-list
panel, including when moving a nested project out of a group. Vertical movement,
edge auto-scroll, hover grouping, keyboard movement and cancellation keep their
existing owners. Dragging outside the panel does not expand the page sideways.

`components/left-sidebar.tsx` composes the navigation and the retained workspace list.
`components/sidebar/sidebar-navigation.tsx` owns the primary links, Add project action,
utility menu and desktop rail. Existing installations with an empty navigation
preference retain their former default order and visibility. The Appearance preference
still owns custom order and visibility, including plugin contributions. Mobile retains the Library row because the workspace dock now switches App and Agent.
The phone drawer uses the same configured destinations above Your projects,
honoring saved visibility and order. Plugin contributions, Account and
Marketplace stay in the header More menu.

The drawer header folds that navigation with a chevron next to More, so the project list
takes the height on a small screen. The fold stays in the header while the rows are hidden,
so the destinations stay one tap away, and the choice is a `sidebar-collapsed-sections`
preference like the pinned and project sections. Desktop ignores it: the desktop collapse
already removes the whole sidebar.

The expanded sidebar defaults to 280 points and preserves saved widths. Collapse uses
the existing persisted panel preference and hides the sidebar. Its own collapse button
is the only toggle while open; the desktop content header restores the opener while
hidden (the window chrome owns it on macOS). Compact layouts keep their drawer button.
The floating macOS opener marks only its button as `data-titlebar-controls`, using
the existing titlebar `no-drag` rule so the underlying header cannot swallow clicks.
`packages/desktop/e2e/sidebar-toggle.spec.ts` covers collapse/reopen, reload and
compact drawer behavior with the macOS renderer bridge.
A 160ms width transition respects system reduced
motion; dragging the resize edge remains direct. Focus mode and restricted viewer
surfaces continue to suppress this chrome. Settings keeps its separate navigation and
Back behavior.

Owner clarification (2026-10-08): the separate Shared Apps destination is paused.
`sidebar-nav/model.ts` omits its builtin from resolved navigation and Appearance
controls, including a previously visible preference. The known key and saved
order/visibility remain dormant; unrelated preference edits preserve them.
Desktop, Guided, compact, rail and navigation search use that same resolver.
Library's Shared with you section opens each app through the existing restricted
viewer. See all expands and searches the list in place. `/viewer`, app-only
startup and existing invitation/connection-return links retain their owners.
See [retention and verification](../../../../../../docs/implementation/shared-apps-navigation-20261008.md).

Add project sits below the scrolling project list, immediately above the footer.
When the selected computer reports an installed CLI older than Amble's bundled supported
version, `cli-update-notice` adds a dismissible notice between Add project and the computer
selector. It offers an explicit host-scoped update review, shows progress and cancellation,
and refreshes that computer's provider models after verified completion. Dismissal is keyed
by computer, provider and target version so a newer bundled version can surface again.
An offline, older or non-owner computer does not offer the action; custom commands are
not updated automatically. The host's provider-install feature owns execution.
The footer keeps the current computer and
connection state, labelled Settings, Help and a More options menu for Account,
Marketplace and Import session. Account authentication, billing and sign-out stay on
the existing Account page. Providers and Extensions remain in host Settings. The
mobile computer selector retains its shared host-selection and revocation behavior.

`e2e/browser/sidebar-redesign.spec.ts` exercises route selection, keyboard focus,
rail persistence, account/marketplace/import entry points, resizing, the compact
drawer's navigation fold and responsive
layouts. The existing sidebar settings suite verifies saved ordering and visibility.
Browser viewport tests do not replace physical native drawer or screen-reader checks.

## Activity and Guided navigation

`features/navigation/activity/index.ts` owns the developer Activity destination and its narrow, React-free
count selector (`features/navigation/activity/count.ts`). It reads the existing session agent directory —
no second notification store, no fabricated history — and counts distinct eligible root agents
per host (`countAttentionAgentsByStateForWorkspaces`), so a blocked sibling is not hidden behind
a workspace's latest activity. The sidebar project badge and Library import that same unit.
Activity is a builtin in the customizable sidebar order (`sidebar-nav/model.ts`), so saved
ordering, visibility and plugin contributions still apply. Activity keeps a requested project
scope while it has no current items; only an explicit host change or Clear resets it. App-only
viewers compose neither Activity nor the Guided sidebar.

Simplified mode renders `components/sidebar/guided-sidebar-navigation.tsx` instead of the Full
rows, honoring saved order and visibility for every available builtin and plugin entry,
including Schedules and History. Plugin entries use the existing `PluginSidebarItem`
owner; builtin actions, experiment gates and fresh-install defaults are unchanged.
See the [visibility fix](../../../../../../docs/implementation/simplified-sidebar-visibility-20261022.md).
Activity uses its real count when shown, and Marketplace
uses its existing Settings destination. The compact
drawer renders the same Guided navigation, and the selected row uses the theme
`surfaceSidebarSelected` token because `theme.colors.accent` is a CSS variable on web and must
never be hex-parsed. Developer keeps its original sidebar, badges, tasks, Share and More.

Guided's More menu offers New workspace in both the desktop sidebar and compact
drawer. `components/sidebar/guided-new-workspace-menu-item.tsx` delegates to the
existing `useSidebarNavActions` action, retaining its selected computer and eligible
project context. The compact entry closes the drawer through `onBeforeNavigate`.
Developer retains its customizable New workspace row and existing More contents.
Both modes' Add a project entry opens the
[shared method chooser](../../add-project-flow/README.md), with Create a new project first.

## Workspace destinations

Workspace open requests read `open` from the same local route params as the
computer and workspace IDs. Only the focused route consumes or clears the request;
retained routes cannot import another computer's agent ID from global search
params. Deferred hydration keeps the request with its original destination.
`navigation/workspace-open-intent.browser.test.tsx` exercises the mounted route,
including cross-host requests, focus, hydration and the existing preview, file,
terminal, setup and draft actions. A missing agent uses a generic icon and label
until its provider is known.

`developer-selection.ts` keeps the App shortcut in the remembered workspace on the
selected host, including projects without a prepared service. It never substitutes a
different app when that workspace is missing. `open-workspace-app.ts` resumes the retained
native preview before consulting the default service. A first launch delegates readiness
to the existing app-preview service owner. App remains visible in an unprepared workspace:
when that workspace has loaded and has no app service script, iOS/Android show a
readable setup alert and its Open app tools action opens that workspace's existing
preview tools. Compact web opens the same tools with persistent guidance. Those tools
lead to Project settings, where App start scripts can detect a preview, add the
proposal to the draft, and save it. A retained preview tab still opens directly.
Startup remains cancellable on host/workspace changes, navigation and unmount, with
progress preventing duplicate Studio taps.

On compact layouts the Library footer card is the one host selector: its checkbox sheet
writes the shared mobile host selection, which drives the Library list, Studio and the app
launcher. Deselecting a host closes the preview the selection no longer covers — the
retained native viewer or its compact-web studio tab — while the host keeps enforcing its
own authorization. The host keeps at least one selection, and the display-preferences host
filter is desktop-only because it would be a second control for the same choice. Desktop
keeps the combobox card, where a host row opens that host's settings. Devices & Access
appears in the sheet only when this install runs the local host daemon, so a client device
never manages companion devices even in a compact window.

The sidebar computer selector's Add host action opens the existing connection method,
direct, SSH, invitation, and code sheets over the current route and panes. Saving a
host closes that flow and leaves the current work visible. Settings retains its own
Add host entry point and host-management navigation. The sidebar browser check in
`e2e/browser/sidebar-redesign.spec.ts` verifies the modal and unchanged route.

The mobile workspace header has an icon-only Play control with the app-service chooser;
it has no Preview or Tools button or pull-down tools gesture. Busy and error states remain
visible, and the accessible name describes the current action. The existing tools panel,
reachable through preview navigation, starts with the shared preview-set
picker for selecting an app preview service, switching views, or running every preview in a set.
It also keeps service controls, launch configuration, repair, changes and terminals together,
plus the developer tools a phone needs while the app runs: Screenshot, Crop screenshot and
Preview errors. Screenshot and Crop ask the admitted viewer for a capture on Android; on
iOS the viewer snapshots itself while still visible and the sheet holds that image until
the user attaches or crops it. The panel's "Preview errors" page lists recent warning/error
codes and appends them to the agent draft.
Agent, Files and Checks remain in the workspace's
existing navigation; the sheet omits those duplicate shortcuts in both experience modes.
Queued requests live in the Agent composer's unified pending list.

`insets/index.tsx` lets the app layout declare when bottom navigation owns the phone's
home-indicator inset. The native `ComposerDock` uses this same inset owner instead of
adding the phone's safe area a second time above the bar. Existing and new-agent composers retain the original
16-point bottom padding without adding a second safe-area gap above navigation, including
when the keyboard is visible. Standalone/focus-mode composers retain their original inset. The browser fixture covers each layout state;
physical keyboard animation remains a native acceptance check.

Normal developer launches from App, Open app, the launcher and saved previews present
the native app viewer full screen. There is no separate Develop or Full screen action
in workspace tools. The preview controls menu can reveal page-history Back and Forward
without reloading the page, and still provides Return to agent, Workspace tools and Close.
Startup and cancellation remain composed by `studio-startup.ts`.

The native viewer keeps the App-left, Agent-right dock. The owner removed its in-preview
Library app switcher on October 10, 2026; app selection remains in the main Library and
existing launcher. `usePreviewQuickAccess` now sends only the exact workspace's activity
with an empty app list for compatibility. It neither enumerates other workspaces nor
responds to retired `open-project` actions. The viewer has no in-viewer Agent panel: Agent leaves the
preview and opens the standard running agent in the app, through the same workspace event
that Return to agent uses. The controls menu keeps Workspace tools, screenshot attachment and Close.
When full screen, Show browser navigation reveals the same WebView's Back and Forward controls;
Hide browser navigation gives the app the space back. Normal chrome also
recognizes a long leftward swipe from the right edge or chrome to the standard running
agent. The retired rightward switcher no longer routes another app. Short drags and
interior gestures remain with the app; platform back/return behavior keeps its owner.
App-only viewers keep their separate restricted viewer and fullscreen startup;
presentation never grants workspace access.

`preview-workspace-navigation.ts` consumes only the authorized client's internal workspace
events. It binds every action to the active host/workspace, closes stale tool sheets,
and retains the legacy Library event receiver for older modules. Screenshot attachment retains its own
consumer. Leaving and returning use the native viewer's existing suspension and fresh
authorization path. On iOS, an ordinary developer switch to Agent retains a loaded,
ungranted document. Backgrounding, recovery, incomplete loads and media grants still
require a fresh document. Android retains its existing ungranted document on return.
The native App view receives only bounded activity states for its admitted workspace;
updates never switch views or carry message text. App-only viewers receive neither
activity nor developer navigation. See ADR-0025 for the retention boundary and the
[removal record](../../../../../../docs/implementation/preview-app-switcher-removal-20261010.md)
for current verification and native acceptance limits.

The no-service App guidance and setup action are covered by
`missing-app-guide.test.ts` and `mobile-navigation.browser.test.tsx`; the latter also
checks that a configured service still enters the existing startup path. The native
alert's rendered layout remains an installed iPhone acceptance check.

Bridge denial/target tests, routing tests, selection/startup port tests and narrow-screen
browser fixtures cover the shared side. Browser fixtures substitute native icons; native
gesture policy tests use the same cases on Swift and Java. Native presentation and gesture
recognition still require a rebuilt physical device. Current source verification is tracked
in root `output/developer-workspace-20260914-lh6kRe`; installed clients are unchanged.

## Workspace switch verification (2026-09-20)

The focused browser suite exercises direct controls at 320/390/1024 pixels, retained
preview tab selection, draft identity, explicit startup and cancellation, and desktop
pane order. Native policy tests cover foreground retention and its invalidation on
background/recovery, incomplete loads and media grants. Bridge tests cover target-scoped
activity and app-only denial. Source checks are separate from installed acceptance:
rebuilt iOS/Android checks must exercise keyboard motion, actual form/scroll retention,
rapid switching, media cleanup, disconnection and revocation. No installed build is
changed by this source commit.

## Guided review follow-up (v0.1.6 source)

Compact source Review changes now sits in Development tools with the unchanged
scoped Explorer callback. Try app/preview remains the beginner review path. The
workspace More menu also exposes this same owner. This supersedes the earlier
primary Review changes arrangement above; no source or preview capability is
removed. Fresh integration verification is pending; see the [Guided record](../../../../../../docs/implementation/guided-beginner-experience-v017-20261004.md).

## Android Library exit confirmation (2026-10-08)

`useAndroidLibraryExitConfirmation`, exported by this feature's public index,
defaults to `/open-project`. The restricted `/viewer` route supplies an explicit
viewer scope and a live idle-home signal from ViewerHome. RemoteAppViewer disables
the guard; opening, retained native apps and SharedSimulator are ineligible. Its focus-scoped Android Back listener asks
**Exit Amble?** only when the Library is active and navigation cannot go back.
Cancel/native dismissal stays in Library; explicit Exit calls React Native's
existing `BackHandler.exitApp`. Repeated Back does not stack dialogs. Disposal
and current focus/history/foreground checks invalidate stale Exit callbacks.
Opened sheets keep their newer-listener dismissal priority; child routes,
native preview activity, restricted viewers, iOS and browser history keep their
existing owners. The guard does not reset selections, drafts or running tasks.
Mocked native checks and physical-device limits are recorded in
[the implementation record](../../../../../../docs/implementation/tester-feedback-navigation-20261008.md).
