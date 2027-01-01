# Projects

## Grouped filters (2026-10-22)

All / Recent / Running uses the approved grouped presentation of the shared
`SegmentedControl`. The existing filter/query state, callbacks, search, project
actions and host owners remain. Other consumers retain the default plain
presentation. See the [retention and validation record](../../../../../../docs/implementation/projects-filter-grouped-20261022.md).

## Browser folder preview removed (2026-10-22)

The owner removed **Preview a project folder** and the browser-only folder-preview
feature. The no-computer view retains Connect, desktop download and Electron
Settings through their existing platform owners. `/local-preview` redirects to
Projects; host-backed project previews and shared apps retain their owners.
Source folders and existing browser-folder metadata are preserved. Validation
remains pending; see the [removal record](../../../../../../docs/implementation/remove-folder-preview-20261022.md).

## Navigation name (2026-10-22)

The former Library is named **Projects** in navigation, the compact header,
the **Your projects** page title and help directions in shipped languages.
`/open-project`, translation keys, `library` feature/storage identifiers and
saved sidebar order/visibility remain unchanged. Project actions, shared apps,
drafts, connection recovery and host permissions retain their existing owners.
See the [rename record](../../../../../../docs/implementation/projects-rename-20261022.md)
for retained entry points and validation. Earlier Library references below describe
the same feature under its previous name.

## Continue from your phone (2026-10-22)

Retired 2026-11-17 by owner request: Projects no longer offers the sidebar download
QR card. Pairing remains in Settings, Pair device and the first-run Mobile step. A
saved `lyre.continue-on-phone.dismissed.v1` preference is left in storage and ignored.
See the [implementation record](../../../../../../docs/implementation/continue-on-phone-20261022.md)
for the original feature.

## Directory subscription performance (2026-10-03)

`useLibraryData` selects only the scoped computers' agent and workspace directory
references through its local `directory-selection.ts`. Stream chunks, terminal
output and changes on unrelated computers no longer rebuild working counts,
attention counts or conversation-title fallbacks. Directory changes still update
immediately through the existing Activity model; no polling interval or count
eligibility changes. The selector retains one small projection, not a new catalog.

`use-library-data.test.tsx` exercises the real adapter under 100 stream-only
updates, then checks working, ready and title changes. `directory-selection.test.tsx`
checks hydration, removal and computer scope. See the
[performance implementation record](../../../../../../docs/implementation/library-retained-chat-performance-20261003.md)
for device evidence and validation limits.

The central project overview rendered at `/open-project` (the sidebar Library destination).

`index.ts` is the public entry. It exports the screen, the presentational content, the data
adapter, the per-computer connection notices, the row action menu and the pure model.

## Ownership

- The feature composes existing owners; it does not create a project/workspace catalog.
  Data comes from `useSidebarWorkspacesList` + `useSidebarWorkspaceEntries` (the canonical
  sidebar projection) and `useProjectIcons`. One session-store read supplies the same
  top-level agent activity as Activity, including project-placed CLI work and a conversation
  title while this device has not hydrated the prompt stream.
- Create/open/provider/pair actions are delegated to their existing owners:
  `useOpenAddProject` (the full add-project flow, including browse/clone/blank project),
  `useHostChooser` + host provider settings, `PairDeviceModal`, and
  `navigateToWorkspace` / `buildNewWorkspaceRoute`.
- Row secondary actions (`LibraryProjectMenu`) delegate to the existing owners the sidebar
  uses: `useSidebarOrderStore` pin state, `useProjectGroupMenuModel` + `useProjectGroups`,
  `buildProjectSettingsRoute`, `buildNewWorkspaceRoute`, `getDesktopHost().window.openNew`,
  `OpenInFileManagerMenuItem`, and the confirmed `removeProjectFromHosts` flow.
- Connection notices read the existing host runtime. Recovery is derived from the shared
  error catalogue (`describeErrorCode`): a pairing/access failure opens the computer's
  existing Connections settings, a transport failure runs the real probe cycle
  (`runProbeCycleNow`), and a copy-only failure offers details alone.
  Initial offline/error notices and connection attention counts wait for the runtime's
  15-second grace period, measured from the first connection check. Successful admission
  ends that period early, so a later disconnect uses the existing immediate recovery.
  See the [startup warning record](../../../../../../docs/implementation/startup-connection-warnings-20261013.md).
- Browsing the Library never starts a provider, preview, service or permission flow.
- Import a conversation appears above the project list, including an empty connected
  computer. It replaces the former import setup card and delegates to `useImportSession`.
  Its Agent sessions, Amble history and Chat history tabs distinguish native continuation
  from a reviewed new-session context handoff. Workspace More composes the same owner.
- Projects already loaded from one computer remain visible and scrollable while another
  computer's directory hydrates. The initial spinner is reserved for an empty catalog.
- Apps shared with this device appear below the project list through `client-preview`'s
  `SharedWithYouSection`. They open in the app-only viewer (`/viewer?open=`), never a workspace,
  and are not counted, badged or ordered with projects.
- The workspace-header and sidebar components are not modified. Workspace row actions
  (rename, pin, archive, copy, read state, labels) stay in the sidebar.

## Identity and state

- Compact status badges use the existing localized full label when a compact
  translation is absent. Failure remains Failed with its real count; an absent
  key never becomes user-visible localization syntax. Light/dark compact browser
  cases preserve the original project actions and desktop geometry.

- A project is keyed by `viewKey` (host + project), never by display name, so two hosts with
  the same project name stay distinct. The Library inherits the sidebar's identity rules.
- `statusBucket: null` means the workspace entry is not hydrated. It is reported as
  `unknown` ("Unavailable"), never as idle. A partially hydrated project also stays
  Unavailable when its only known workspaces are idle. Known Needs input, Failed,
  Ready, Working and Scripts signals remain visible while other workspaces load.
- A project whose computers are all offline also reports Unavailable
  (`libraryProjectRowStatusKey`); its last-known conversation and timestamp stay visible.
- `running` means work in progress only: a running app/service (`hasRunningScripts`) or a
  running agent (`statusBucket === "running"`). Waiting-for-input and ready-to-review are
  separate (`needsInput`, `ready`) and are not running.
- Agent work and running scripts are separate badges. A running service with a port is labelled
  "App running"; a command is labelled "Scripts running". Neither hides a permission request or
  failure, and process state does not claim preview health.
- Default ordering (`orderLibraryProjects`): explicit pinned projects first, then the project
  with the most recent real work activity (workspace status-entered time), then name. The
  Library never writes the sidebar order or group state.
- The desktop Library is a full overview: sidebar display filters, collapsed rows and
  quick-launcher tile visibility do not remove projects from it
  (`resolveLibraryHostFilters`). Compact follows the phone's one host selector.
- Desktop rows reserve consistent columns at 1200px and above. From 900–1199px the
  conversation moves below the project identity and badges. Phone rows place the avatar,
  title, workspace/time metadata and a non-idle status in one compact rail, with
  the last conversation below only when available. The whole row is the accessible primary
  Open/Details action; the kebab is its only trailing control. Desktop rows retain their
  visual Open/Details cue. When listed projects span computers, phone rows show the computer
  on its own line; a single listed computer is named by the compact header picker instead.

- Library search uses the shared field size matching its filter control: `md` on
  desktop and `sm` on compact layouts. Search focus, text edits, clear and filters
  retain their owners. Other SearchField consumers keep their existing geometry
  when no size is requested. Themed browser cases check matching row heights,
  compact wrapping and typing in both light and dark themes.
  The header stack uses the existing spacing token to separate its description
  from the search row; browser geometry checks verify the visible gap on desktop.

## Tests

The inline chat/provider setup dock reserves its full content height, allowing the
Library to scroll on small screens. It does not constrain itself to a fraction of
its own measurement. The narrow/short-window, compact, zoom and themed regression
composition and 0.1.8 intake requirements are tracked in the
[overlap fix record](../../../../../../docs/implementation/library-small-screen-overlap-20261018.md).
Fullscreen editing and ordinary workspace capacity retain their existing owners.

The redundant Projects heading is removed on desktop and compact layouts (owner
request, 2026-10-18). Your projects is now the title; computer selection, search,
filters, project rows and all actions keep their existing owners and locations.
Existing content unit and light/dark browser cases verify the retained title,
controls and rows without the secondary heading.

The Library setup shortcuts have no section heading (owner request, 2026-10-18).
Add project, AI setup and phone pairing retain their existing cards and handlers.
`library-content.browser.test.tsx` checks the heading is absent and the desktop
shortcuts still share one row; compact layout and callback coverage remain in
the existing Library suites.

- `model.test.ts` — identity/grouping, host aggregation, running semantics, unknown/partial
  hydration, search/filter, open target, default ordering, row status, primary action,
  latest work, host-filter policy.
- `library-content.test.tsx` — jsdom render of the header summary, the single row list,
  Open/Details primary actions, per-row secondary actions, setup shortcuts, the connection
  notice slot, and every empty/loading state.
- `library-connection-notice.test.tsx` — online/connecting render nothing; a pairing failure
  offers review, a transport failure offers a real retry, a copy-only failure offers details.
- `library-project-menu.test.tsx` — pin/unpin through the shared preference, new workspace,
  project settings and removal entry points.
- `library-content.browser.test.tsx` — real Chromium render at desktop and phone widths,
  including one shared rail for the project list, a single desktop setup row, wrapped
  setup cards, the actual compact row/menu hit areas at 320px, 390px, and 150% zoom,
  and scrolling cached rows while another computer loads.

## Limits

- Physical-device and paired-client rendering are not established by these checks.
- The native in-viewer Library/App chrome is a separate owner and is unchanged.
- There is no archived-project surface in the app. Archived agents stay in History, archived chats stay in Import
  session, and an archived workspace still recovers when it is opened.

## First launch without onboarding (2026-10-01)

The **Download Amble** action opens the official site for desktop downloads,
`https://www.lyrestudio.net/`, through branding's public `LYRE_WEBSITE_URL` and
the existing platform external-browser opener. Welcome and the retained connection
footer use the same destination. Releases keeps its separate GitHub destination.
Electron Settings retains its platform gate and handler. The later October 22
removal retires browser folder preview.

The October 8 owner clarification adds one optional **Need a walkthrough?**
button during the first Library session. The product-help public entry owns its
device-local offer state; Library supplies its focused state and explicit
Settings navigation. An ignored offer is absent on later launches; Settings >
Support > About retains the guide. The button is a secondary action, and neither
display nor storage hydration opens a tutorial or starts connection/setup work.
Saved work, drafts, Connect and restricted app-only/invitation startup retain
their current owners. See
[retention and verification](../../../../../../docs/implementation/walkthrough-first-load-20261008.md).

Fresh installs enter the ordinary Library. With no saved computer, browsers explain
**Your browser needs a Amble host**, describe connecting to Amble running on a computer
using its pairing link or QR code, and offer **Connect to a host**. The action uses
the existing Settings connection-method owner through `onAddComputer`. The browser
condition is `isWeb && !getIsElectron()`; Electron and native clients retain
**No computers yet** and **Add a computer**. There is no new first-visit flag: the
guidance remains while there is no saved host and disappears once one is saved,
including when that host is offline. See the
[browser first-open record](../../../../../../docs/implementation/browser-host-first-open-20261017.md)
for the retention map and current validation status.

Host-dependent shortcuts, the empty host picker, search and filters stay out of
the no-computer state. The desktop download link retains its platform gate;
an Electron install with no computer offers Settings, where
the existing Enable local daemon control remains available.

While no computer lists a project, the page shows start tiles in place of the empty
list and the shortcut cards: Add a project, Import session, Setup providers and, on
an install with its own computer, Pair device. They are shown only once every saved
computer has answered, ignore the page's computer filter, and leave once a project
exists. An app launch with no workspace to restore also opens here in that case
(2027-01-01 owner request) instead of New chat. The loading screen waits up to three
seconds for the computers to answer; links, pairing, Welcome and setup are unchanged.

The chat composer appears directly below when the chosen
computer advertises `ambleChatWorkspaces`. It reuses `NewWorkspaceScreen` with the
`library-chat` presentation, including provider controls, attachments, host-owned creation,
error handling and a persistent draft per computer. Sending creates the conversation;
opening the Library does not start an agent. With projects, Import remains in the sidebar and new
workspace owners; the main Library does not repeat that action. AI configuration
and local pairing keep their owners.
The Library composer stays mounted through creation's workspace publication and navigation;
creation failures retain its draft and existing retry behavior. Its active-route guard is
`/open-project`, while ordinary New workspace keeps `/new`. It does not change the saved
terminal launch target. Selecting another computer uses that computer's own draft.

The 2026-10-03 source check passed 94 Library, route-guard and managed-AI consent cases,
19 Chromium layout cases, app and desktop type checking, and the end-to-end Library
draft/reload/phone/send flow with project cleanup. Desktop and phone browser captures were
inspected. Repository verification stops on 11 unrelated marketing formatting issues;
architecture checking reports the unrelated Settings import of `remote-app/catalog`.
Installed desktop and physical-device acceptance remain separate.
Search, filters and the Add project shortcut return when there are projects. Loading,
cached/offline data, shared-app isolation and saved pane/order preferences are retained.

The empty Library groups its primary action, shared apps, setup shortcuts and community
links in the center of the available space below the header and connection notices.
The existing desktop width limit centers the group horizontally; short viewports scroll
the full group. All actions retain the owners and entry points listed above. Populated
and loading views retain their top alignment. Verified with the 84 Library unit checks,
19 Chromium checks and desktop type checking; installed-device acceptance is separate.
The additional full-height capture hit browser startup timeouts twice. `pnpm verify`
passed root formatting and lint (warnings only), then was stopped after stalling in
the foundation style scan. Scoped Library lint and formatting pass; the full gate and
full-height visual acceptance remain unverified.

See [the retention and verification record](../../../../../../docs/implementation/onboarding-removal-20261001.md).

## Selected computer scope (2026-10-02)

The desktop computer selection reaches the existing directory adapter before rows
are built. Loading and refresh follow that selection. Placement projection also
narrows hosts and workspaces before attention, activity, icons and ordering are
calculated. Open, Details and the existing row menu therefore receive only the
selected computer's placements; All computers retains the original aggregate.
Connected and attention counts describe the same scope. The pre-search project
count is scoped too, so an empty computer offers Add a project rather than No matches.
Search text, filters, pin identities and saved sidebar preferences are preserved.
The compact host picker retains its existing owner.

Retention evidence: `library-screen.test.tsx` exercises the real data adapter and
screen together for selection, counts, Details, creation and retained search;
`model.test.ts` covers multi-host placement projection and navigation. Existing
content/menu/browser suites retain the visual and secondary-action checks.

Validation for this scope repair: 84 Library unit and 19 Chromium cases pass;
desktop type checking and scoped native lint pass. Desktop and 390px component
captures were inspected. App types are blocked by missing native Google types and
concurrent provider/translation edits. The attempted repository verification and
architecture checks fail on concurrent non-Library style/import changes; this is
not a clean combined-source gate or installed-device acceptance.

## Personal app icons (2026-10-03)

The project menu and Settings Projects rows compose `projects/icon-menu` for
Choose app icon and Use original icon. Personal remote-project choices live in
`projects/local-icon-store`; `useProjectIcons` overlays them on the host cache.
Only an identified local Electron daemon uses the existing host setter, making
that machine's icon visible to its app viewers. Existing host project settings
remain host-scoped. Upload/reset, persistence, isolation and renderer evidence:
[app icon record](../../../../../../docs/implementation/app-icons-20261003.md).

## Guided task starts (v0.1.6 source)

Owner update (2026-10-22): Simplified no longer offers a separate Make an app
button in empty or populated Libraries. Open existing work keeps the full
`useOpenAddProject(preferredHostId)` chooser, including blank-project creation,
folder, clone and import methods. Full retains its existing Add a project entry.
The explicit `guided` presentation flag retains the setup labels and conversation
disclosure independently of an app-start callback. The project-free chat remains
under Start a conversation; its mounted draft survives disclosure and mode changes, and inactive
content inherits `RetainedPanelActivity`. Connect AI keeps the selected computer's
provider owner; Connect my phone retains local pairing. Use this computer is gated
by the existing `streamWholeDesktop` or saved-app `streamRemoteApp` capability. It
opens the existing Remote Desktop chooser with a computer ID only. No
workspace, capture or agent is started. Selected unsupported hosts do not redirect.
Full keeps its ordinary entries. The original October 22 removal recorded 114
Library unit passes, 47 Chromium action/layout passes, App/config types and scoped
formatting/lint on its recorded inputs. Those results do not qualify the later
combined release tree. Its cases cover empty and populated Projects, phone and
desktop widths, light/dark themes, retained conversation drafts and capability
denials. Browser fixtures and isolated live-preview evidence remain distinct from
installed-device acceptance. The older `v018-library.browser.test.tsx` attempt
failed before collection because its runtime mock omitted `useHosts`; that failure
remains recorded. See `output/library-remove-make-app-20261022/`, the
[release test ledger](../../../../../../docs/releases/release-test-ledger.md) and
the [Guided record](../../../../../../docs/implementation/guided-beginner-experience-v017-20261004.md).

## Continue from your phone (2026-10-22)

Retired 2026-11-17 by owner request: Projects no longer offers the sidebar download
QR card. Pairing remains in Settings, Pair device and the first-run Mobile step. A
saved `lyre.continue-on-phone.dismissed.v1` preference is left in storage and ignored.
See the [implementation record](../../../../../../docs/implementation/continue-on-phone-20261022.md)
for the original feature.

Browser-only folder preview is retired by owner request. Saved `/local-preview` links return to `/open-project`; host-backed project, connection and normal preview workflows remain with their existing owners. See `docs/implementation/remove-folder-preview-20261022.md` for retained data and pending verification.

content inherits `RetainedPanelActivity`. Connect AI opens the selected computer's
AI & agents > Connections through `/settings/hosts/:serverId/ai`; without a
selected computer it retains the computer chooser. Connect my phone retains
local pairing. Use this computer is gated
by the existing `streamWholeDesktop` or saved-app `streamRemoteApp` capability. It
opens the existing Remote Desktop chooser with a computer ID only. No
workspace, capture or agent is started. Selected unsupported hosts do not redirect.
Full keeps its ordinary entries. The October 22 removal passes 114 Library units,
47 Chromium action/layout checks, App/config types and scoped formatting/lint.
The new absence and retained project-chooser cases cover empty and populated
Libraries, phone/desktop widths and light/dark themes; existing cases retain the
conversation draft and capability-denial coverage. Captures are browser component
fixtures, with installed-device acceptance separate. Input-bound attempts and live
preview evidence are in `output/library-remove-make-app-20261022/` and the
[release test ledger](../../../../../../docs/releases/release-test-ledger.md).
The isolated live preview also passes desktop/phone absence and project-chooser
checks. The older `v018-library.browser.test.tsx` fixture fails before tests load
because its runtime mock omits `useHosts`; its failed attempt remains recorded.
Earlier intent and evidence remain in the
[Guided record](../../../../../../docs/implementation/guided-beginner-experience-v017-20261004.md).
