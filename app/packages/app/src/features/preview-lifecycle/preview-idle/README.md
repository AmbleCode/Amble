# Preview inactivity

## Configurable policy (October 17 source candidate)

General > Preview edits the selected computer through the existing authorized
daemon configuration owner. LAN and Relay each offer 5, 10, 15, 20, 25, 30 and
45 minutes; 1, 2, 3, 4 and 5 hours; Never. Defaults remain two hours on LAN and
thirty minutes on Relay. `settings.tsx` owns these controls; `host-policy.tsx`
observes the existing config replica for developer surfaces and persisted tabs.
The shared contract is `@getpaseo/protocol/preview-idle`.

Never owns no inactivity timer but retains the last interaction timestamp.
Re-enabling or changing a limit uses that timestamp. Supported private viewers
consume host-advertised policy; status and renewal never count as interaction.
New native metadata is explicitly negotiated and polled only by a visible current
viewer. Hidden/disposed/replaced viewers ignore late results and stop polling.

The separate five-minute authorization lease still expires unless a supported
client renews it through fresh host checks. Old peers/native modules retain their
original deadline. Saved legacy app-only native connections without the new
capability retain their existing viewing policy; this candidate does not migrate
them, reset their pairing or claim that Never works on that route.

This is source-only, with all affected qualification pending. See the
[settings contract and retention record](../../../../../../docs/implementation/preview-idle-settings-20261017.md).
The following describes the retained default behavior.

A Local/direct preview closes after two hours without interaction; Relay retains
its thirty-minute limit. An unresolved first route defaults to two hours without
claiming Relay. The same retained viewer keeps its confirmed route through reconnect.
Hidden previews retain their clocks. Route changes adjust the period from the last
interaction, never from the observation, and do not remount the viewer.
Pointer movement, clicks, typing, touch, wheel input and Keep running extend only
the receiving preview. Polling, frames, selection and refresh data do not extend it.
After suspended timers resume, an overdue preview closes before accepting new input.

`index.ts` exposes the UI boundary, activity context, tab eligibility and injected
clock. `lifecycle/index.ts` exposes the UI-free clock to the native private viewer.
The clock owns its timers and cancels them on removal, replacement and disposal.
Input changes the deadline without recreating a timer for every pointer movement.

`screens/workspace/workspace-preview-idle-host.tsx` composes persisted tab clocks
at the application root. It delegates closure to the layout store and releases
both browser guests of a unified preview through the existing resource owner.
Modified document tabs remain open and are checked again after another idle period.
Sheets, private viewers and native desktop sessions call their normal close owner.
The native private bridge also owns a clock for phone opens outside
a tab, using its authenticated selected offer. Cached lightbox content is local.
Host-bound wrappers use the existing admitted client; private browser, Electron and
simulator providers expose only the current viewer route classification.

The PDF sandbox reports only a bounded activity marker. The enclosing boundary
accepts it only from an iframe it owns; native WebViews use their existing message
handler. Desktop guests and native viewers report input through their existing
local bridges. No protocol, capture permission, invitation lifetime or host app
authority changes. The host process clock uses the existing authorized lease owner:
Amble-owned shared, per-client and native apps use two hours locally and thirty
minutes on Relay. A current exact-runtime Local contributor selects the longer
period for a shared process. Losing that contributor uses the last interaction
time for the shorter Relay period.
Accepted scoped input or Keep running renews the exact runtime, including before
a queued stop commits; route changes and read-only status do not. A process whose
stop has already committed cannot be revived. Invitation, grant, lease, revocation, last-viewer cleanup and
native background deadlines remain independent and unchanged. Old providers that
do not expose route proof remain unknown; no route is inferred from a URL or label.

See the [retention and verification record](../../../../../../docs/implementation/preview-idle-close-20261005.md).
