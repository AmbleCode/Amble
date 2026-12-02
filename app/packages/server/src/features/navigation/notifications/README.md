# Notification ownership

`index.ts` owns host-only prompt attribution: admitted principal plus stable client ID.
Session creates this from its admitted connection, never a request-supplied identity.
AgentManager retains it on each active foreground run, adds accepted steering sources,
and strips it before provider execution. Initial prompts, typed/voice messages, and
shared-queue publication all use this same source. The host queue retains the source
for disconnected-client text dispatch and removes it when the entry retires. Attachment
summaries do not gain offline execution authority.

Completion notification callbacks follow actual live, non-stale `turn_completed`
events before the run retires, independently of the unread-attention flag. Canceled
turns do not emit finished notifications. Final error-state transitions preserve source
attribution after the run retires and notify for subsequent errors even while unread.
Internal/delegated agents keep their existing notification suppression.

Websocket delivery still checks existing workspace subscriptions and authorization.
It filters eligible recipients by client mode before applying presence routing;
only the recipient-relative `isOwnPrompt` boolean crosses the wire. Push token leases
persist mode/principal/client and filter before delivery. Permission revocation removes
principal leases, and revoked sessions cannot renew through heartbeat. Existing viewer
and restricted-developer push-registration denials remain intact.

Wire additions (`notificationMode`, `isOwnPrompt`, `notificationPreferences`) are
optional; legacy clients keep All behavior, and new clients accept legacy payloads.
These optional fields are retained in the combined foundation protocol candidate
0.9.7-beta.85. Existing root protocol and host grants are unchanged. Old hosts need
an update to implement delivery preferences;
see the app feature guide for the capability gate. Legacy unbound push leases preserve
existing behavior until renewed or their 48-hour expiry; they are not new grants.

A background native phone does not count as a desktop OS-notification recipient,
even when its last interaction was recent. Push becomes eligible immediately when
the native visibility heartbeat reports background, retaining other active-client
presence and focused-conversation suppression.

## Workspace preferences (2026-10-02; scoped verification)

The pending foundation protocol beta.85 adds optional `workspaceNotificationMutes`
to client heartbeats and push registration, plus the optional
`workspaceNotificationPreferences` host capability. The map uses host-local
workspace IDs and epoch-millisecond deadlines; null means off until resumed.
Absent entries or expired deadlines retain ordinary notification eligibility.

Session keeps the map per admitted client source. Renewal uses the existing
principal/client attribution and workspace.read authorization; muting grants no
additional access. Outgoing agent/terminal attention remains visible, while recipient
selection filters their workspace alerts. Push leases persist the same map and apply
it to payload workspace IDs before delivery, including after host restart and while
a phone is offline. Fresh leases are rewritten when the map changes. Existing token
revocation and principal revocation remain authoritative. Legacy clients may omit
the field; omitted updates retain the previous map and an explicit empty map resumes
all workspace overrides for that source.

See the app feature guide and
[the workspace notification implementation checkpoint](../../../../../../docs/implementation/workspace-notifications-20261002.md)
for scoped source, unit and browser evidence and remaining installed push and
physical-device acceptance. This evidence does not qualify installed push or
physical-device delivery.

## Push reliability (2026-10-16; isolated experiment)

The existing `server/push` owner bounds transient delivery to five attempts, with
request timeouts and bounded pending batches. Every attempt rechecks current leases,
principal/client identity, notification mode and workspace mutes. A provider rejection
can revoke only the lease captured for its request, preserving a later replacement.
`PushNotifications.dispose()` runs first during WebSocket server shutdown and cancels
in-flight requests and backoff waits while refusing new sends.

Retries are held in memory and do not survive host restart. An ambiguous provider
response can duplicate a notice; successful submission does not prove OS delivery.
Native token retirement remains client-owned: durable old-token intent, synchronous
host-removal disposal and a per-host in-flight counter prevent late refreshes or
remounts from reinstalling a lease during overlapping revocations. The counter is
released on completion or error so a deliberate later re-add remains possible.

Existing expiry, grants, modes/mutes, presence routing and older-peer gates retain
their owners. These changes are excluded from current builds and releases; see the
[fork integration record](../../../../../../docs/implementation/paseo-fork-integrations-20261016.md)
for source rights, scoped evidence and outstanding acceptance. Installed push,
physical-device behavior and aggregate release gates remain separate qualifications.

## ntfy removal (2026-10-17)

The owner removed ntfy delivery. Existing notification settings and delivery
retain their owners. Compatibility and validation are recorded in the
[removal record](../../../../../../docs/implementation/ntfy-removal-20261017.md).
