# View focus registry and framing

Updated 2026-10-16. This feature supplies the client-local registry used by
`list_view_targets` and `focus_view`, plus geometry for framing a region of a
captured desktop. It composes existing viewer and navigation owners.

## Public entry and inventory

| File            | Responsibility                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| `index.ts`      | `registerDesktopFocusView`, `listDesktopFocusViews`, `focusDesktopView`; exports `frameDesktopRegion`     |
| `frame.ts`      | Maps normalized captured-image regions to bounded zoom/pan using source dimensions, viewport and Fit/Fill |
| `index.test.ts` | Registry scope, availability, disposal and late-result cases                                              |
| `frame.test.ts` | Center/edge framing, zoom bounds, letterboxing, DPI, Fill and missing dimensions                          |

Registry IDs identify one client instance and registration. Eligibility requires
the exact host, an optional matching workspace, and the viewer's current
`available()` check. Disposal removes the target. Focus checks eligibility again
after an asynchronous result, so a disposed or withdrawn view cannot return a
successful confirmation. The registry neither opens a viewer nor admits capture
or remote input.

## Existing owner composition

`desktop/browser/automation/view-focus.ts` discovers admitted Electron browser
guests that still have a browser tab in the caller's host/workspace layout.
It returns `browserId` for `browser_snapshot`; focus can navigate to HTTP(S) or
scroll a fresh element reference into view, then selects that exact tab and calls
`navigateToWorkspace` with `preserveFocusedTab: true`. Connection disposal, a
changed route or a replaced/closed tab
suppresses late reveal. Native and rendered app-preview surfaces have no browser
target here.

The web and native `whole-desktop` viewers register through this public entry.
Only an active, visible, connected live native-screen session is eligible; saved
gateway sessions are excluded. Web viewers optionally bind to the Agent return
workspace; otherwise the target is host-scoped. Native phone viewers are
host-scoped and fence the current page generation. Existing viewing authority
retains its owner; app-only access does not admit a desktop target.

`frameDesktopRegion` accounts for contain/cover scaling and clamps zoom to 1–4
and pan to the displayed image bounds. Desktop focus updates local presentation;
it does not capture another screen or click/type into the host. Omitting the
region resets zoom/pan using the full captured-image bounds while retaining
Fit/Fill. `whole-desktop/native-view-focus.ts` requires an acknowledgement from
the current WebView page within three seconds; disposal or missing video
dimensions fails the request. `remote-app/native-peer.ts` and its generated page
helpers apply and acknowledge that transform.

The runtime advertises focus-only commands on clients without Electron browser
automation. Existing browser operations retain their capable-client selection.
See the [implementation record](../../../../../../docs/implementation/agent-view-focus-20261016.md)
for the retention map and source/installed acceptance boundary.

## Host compatibility

The first connection advertises only the existing Electron browser commands.
Focus registration waits for `server_info.features.viewFocus` and explicit
`workspace.write`. Native and plain-browser clients send no browser registration
to older hosts. Disconnect disposes the registration before a reconnect can
restore it. This gate adds no developer or desktop permission.
