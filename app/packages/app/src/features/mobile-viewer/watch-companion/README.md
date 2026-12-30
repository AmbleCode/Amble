# watchOS companion

Optional SwiftUI/iPhone source foundation: agent status, recent reply, reviewed dictation,
phone-relayed voice notes, Allow once/Deny for plain tool requests, a full redacted command, one
queued send, foreground live calls, capability readiness and a metadata problem log (ADR-0079
amendments). Native compilation and device acceptance are pending.

`index.ts` exposes `WatchCompanionHost`. The injected controller owns bounded local requests, live
target bindings, send receipts and the optional queue. The source adapter reads existing
host-filtered sessions; the composer retains submission/acknowledgement ownership. The phone
loads a chat's messages only while it is on screen, so `reply-sync.ts` reads the newest reply of
the chats the watch follows. Capability
readiness is computed on the phone (`capabilities.ts`) and sent as booleans and reason codes. The
problem log is written on the watch and stored on the phone (`log.ts`, native module), metadata
only. The native module owns WatchConnectivity; SwiftUI lives in `../../../../watchos/`.

The bridge activates only in builds with `LYRE_WATCH_COMPANION=1` and lives as long as the app.
Host grants, provider consent and Apple's current access gate remain authoritative. `presence.ts`
decides what the link may do: in front, the app's own gate; in the background, a fresh eligibility
check, which admits only accounts outside Apple's age rules. `background-refresh.ts` verifies the
computer's connection before a request starts anything there, and keeps a connection that still
answers. A recording or a waiting note asks iOS for a little more time (`holdForPending`). The
watch receives no host credentials, source paths or permission actions. Unknown delivery retains
the draft and never automatically resends.

See [watchOS development](../../../../../docs/watchos.md) for setup and remaining acceptance, and
the [implementation record](../../../../../../docs/implementation/watchos-companion-20261016.md)
for validation and retention.
