# Notifications

## Per-agent attention

An agent tab menu (and the Activity agent menu) can mark the agent unread, mute its
notifications, or give it its own notification sound. Mute and sound are choices of this
device, stored with the other notification preferences; muted agents are also sent with the
push registration so the host skips them. Mark unread is host state.

## Native response consumption (2026-10-14)

The UI-free `responses/index.ts` entry owns the native response listener and
startup receipt. A handled tap clears only its matching Expo cached response, so
restarting the iPhone/iPad router does not replay an old chat selection. Fresh
launch taps and repeated deliveries with distinct dates/actions remain usable;
newer live responses supersede an older startup snapshot. Disposal retires pending
startup reads and permission-action fallbacks. Existing target routing, host
authorization, notification preferences and web/desktop click owners are retained.
The F-Droid adapter keeps its notification-free behavior.

The tab owner already persists focused pane/tab IDs and waits for
layout hydration. That owner remains in place. Its inspected notification router
also leaves the last response cached; it is not a fix for native replay. See
[the comparison and restoration record](../../../../../../docs/implementation/chat-restoration-20261014.md)
for regression evidence and the physical-iOS acceptance limit.

`index.ts` exposes the Settings panel on phone, web and desktop. `state/index.ts`
exposes preferences to activity tracking and notification delivery without importing
Settings UI into runtime composition. The per-client AsyncStorage preference
(`amble-notifications-v1`) survives restarts; separate devices have independent choices.
All activity is the default, preserving existing delivery.

The section is three groups. **Notify me about** is one card: a lead row names the
group and states the device scope, then three radio rows carry the choice and its
explanation.

- **My prompts only:** alerts when prompts sent from this device finish, need
  permission, or fail, including queued prompts.
- **All activity:** alerts for all prompts, plus terminals needing attention and apps
  that fail to start.
- **Off:** turns off activity alerts on this device. Updates, errors and permission
  requests stay visible in Amble.

Phones add an **App icon badge** card under the same section; it is owned by
[`../app-badge`](../app-badge/README.md) and is independent of the alert choice.

**Sound & test** is desktop-only and owned by `desktop-notification-controls.tsx`:
the saved sound toggle and an explicit test action. When OS access is missing the test
action stays disabled and the row links to the existing Permissions destination, which
owns every system grant. **Delivery status** collects offline and older-host warnings
into one card; a connected host that advertises `notificationPreferences` adds no row.

`use-client-activity` sends the hydrated choice on heartbeat, on preference changes
and on reconnect. Native push subscriptions serialize token work, send the latest
choice after async permission requests and dispose their connection/store listeners.
An initial Off choice does not prompt for OS permission.

The host advertises `notificationPreferences`. Settings identifies disconnected or
older hosts; changes cannot apply to an offline host until reconnection. An older host
cannot implement My prompts only/Off push filtering; the native subscription revokes
its cached token when that host supports existing `pushTokenRevocation`, otherwise
Settings still requires a host update. No alternate filtering protocol is invented.

The existing presence routing is retained among eligible recipients: a visible,
focused conversation suppresses alerts, otherwise the most recently active client
receives the alert, and push is used when no eligible client is present. Clicking a
notification still opens its existing workspace/agent/terminal destination.

Unit tests cover persistence, per-device isolation, mode filtering, heartbeat updates,
native reconnect, async preference changes, old-host gating and subscription cleanup.
Browser tests exercise the real Settings menu at phone/desktop widths. Installed
phone push delivery and native notification banners require updated host/client builds
and physical-device verification; source tests do not establish that acceptance.

A background native phone does not count as a desktop OS-notification recipient,
even when its last interaction was recent. Push becomes eligible immediately when
the native visibility heartbeat reports background, retaining other active-client
presence and focused-conversation suppression.

## Workspace mute (2026-10-02; scoped verification)

A workspace's three-dot and desktop right-click menus both expose **Notifications**.
Choose Mute for 15 minutes, 1 hour, 2 hours, 8 hours or 1 day; Turn off notifications
has no deadline. Resume notifications removes only this workspace override and
preserves the device's My prompts only / All activity / Off setting.

`workspace-menu.tsx` owns the shared menu page. `use-workspace-mute.ts` owns one
expiry timer for each mounted consumer and cancels it when the deadline changes or
the consumer unmounts. An open page and its trigger update at expiry without a store
write; notification delivery independently compares the persisted deadline with now.
The existing preferences store keeps `workspaceMutes[serverId][workspaceId]` in
`amble-notifications-v1`; legacy mode-only storage gains an empty map. Separate hosts,
workspaces and receiving devices retain separate choices.

Heartbeat and native push registration send only the selected host's map through
existing lifecycle owners. An offline computer is explicitly described as pending
reconnection for push changes. A connected host without
`workspaceNotificationPreferences` requires an update for workspace push filtering;
the client still filters local OS alerts carrying server/workspace IDs. Do not claim
that an older host's background phone pushes are muted. Notices without workspace
identity are not attributed to an arbitrary workspace.

Activity, attention, permissions, navigation, notification click targets, global
modes and desktop sound/test controls retain their existing owners. The exact
retention map, recorded checks and remaining acceptance are recorded in
[the implementation checkpoint](../../../../../../docs/implementation/workspace-notifications-20261002.md).

## Finish summaries (2026-10-03; scoped verification)

Opt-in, off by default. **Group finished work** collects routine
"Agent finished" notices and sends one summary when the chosen cadence elapses;
permission requests, failures and terminal attention are never queued. Cadence
is 5, 15 (default) or 30 minutes, and the cadence row appears only while the
summary is on. The choice lives in `amble-notifications-v1` next to `mode` and
`workspaceMutes`, so it is per device and survives restart.

`digest/queue.ts` is the bounded queue and the summary builder; it is pure and
takes its summary copy as arguments. `digest/delivery.ts` owns the single
interval timer, the preference watch, the mute/focus/scope re-checks and the
summary copy. The queue holds 50 notices and reports what the bound discarded, so
a client that never flushes cannot grow without limit. `session-context.tsx`
routes one call — the attention notice it already builds — through
`deliverAttentionNotification`, and mounts `startCompletionDigest` with the feed
it delivers; the last `disposeCompletionDigest` sends whatever is still queued
and clears the timer.

A summary of one retained notice is that notice unchanged, including its click
destination. A summary of several is titled with the number of retained
completions, names up to three workspaces, counts the retained ones it did not
name, and opens the most recently finished conversation. Completions the queue's
capacity discarded appear only as the `summary.truncated` line: nothing survives
of them to re-check, so they are never counted.

At flush, an entry is dropped if its workspace is muted, if that conversation is
focused and visible, if the computer went offline, or if the host stopped
publishing that workspace — a revoked workspace is never announced. Alerts set to
Off drop the queue, and a flush checks that itself so an unmounted owner cannot
leak one. Narrowing the mode from All activity to My prompts only or Off also
discards the queue: prompt provenance stays on the host, so a queued notice
cannot be re-checked against the narrower mode. That is staleness handling on
this device; the host still authorizes every read.

The digest is local delivery only. Remote push is host-owned and still arrives
immediately, so a phone with Amble closed, or a background phone the host also
pushes to, is not summarized. No heartbeat or wire field was added, so old hosts
and the previous release are unaffected; the Delivery status region keeps its
existing meaning.

See
[the digest implementation record](../../../../../../docs/implementation/notification-digests-20261003.md)
for the retention map, checks and the platform limits this does not cover.

## Native push reliability (2026-10-16; isolated experiment)

`push-notifications/internal/subscriptions.ts` persists bounded old-token retirement
intent before replacing the cached token. Failed retirements survive reconnects and
restarts. Retiring tokens are silenced on capable hosts, and the current token and
latest preference are registered last to preserve Session heartbeat metadata.

Explicit host removal synchronously disposes that host's mounted push owners before
awaiting storage or unregister replies. A per-host counter blocks new mounts throughout
all overlapping revocations; cleanup releases it on success or error. A deliberate
later re-add can register normally, and other hosts retain their owners. Stopped
continuations cannot register a late token or overwrite a remount's retirement state.

Host retries remain bounded and in memory; ambiguous provider outcomes can duplicate
a notice. This experiment is excluded from current builds and releases. See the
[fork integration record](../../../../../../docs/implementation/paseo-fork-integrations-20261016.md)
for source rights, verification and remaining gates. Physical push delivery and OS
notification banners remain unverified by these source checks.

## ntfy removal (2026-10-17)

The owner removed ntfy delivery. Existing notification settings and delivery
retain their owners. Compatibility and validation are recorded in the
[removal record](../../../../../../docs/implementation/ntfy-removal-20261017.md).

## Notification sound (0.2.7)

The desktop app and the browser offer **Notification sound**: the system's own, which is
the default and changes nothing, or one of six tones. `sound/` owns it. The pick is per
device (`amble-notification-sound-v1`). With a tone picked, `sendOsNotification` sends the
notification silent and plays the tone itself. The desktop app's **Play sound** switch
mutes the tone too, and a browser keeps its own sound until the page has been used once.

The tones are synthesized in `sound/tones.ts` and shipped as short WAV files under
`assets/notifications/` for APNs and Android raw resources. Phones keep the same pick in
AsyncStorage, announce it with push registration (`notificationSound` on hosts that advertise
`features.pushNotificationSound`), and the host names the bundled file and Android channel in
each Expo push message for that device. Android creates one channel per tone before asking for
a push token; iOS bundles the six files through the `expo-notifications` config plugin.
