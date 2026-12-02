# Preview authentication

`index.ts` exposes the common controller, themed continuation surface, bounded
return parser and platform adapters. The owning viewer supplies a
`PreviewAuthenticationPort` bound to its exact device, target, lease and document.
The controller never owns a host runtime or app authentication backend.

`control` performs status, begin, complete and cancel through that owner. Optional
`launch(attemptId)` and `onReturn(listener)` let an embedding client use its own
trusted device-browser owner. Both are required to select that adapter. A plain
web client can use the gesture-safe browser fallback; an extension can inject
these operations without an Electron facade. The adapter must retain its host
authority privately and resolve the host-approved launch destination from the
live attempt. Generated app content cannot provide arbitrary browser URLs or
receive owner credentials through this interface.

`PreviewAuthenticationSurface` polls only while active, offers Continue sign-in
and cancellation, and distinguishes returned, expired and failed states. Returned
means the browser handoff finished; it never means the app is authenticated.
Closing or replacing the viewer retires its pending work. The native owner
composes optional native methods while the existing viewer retains document,
foreground, media and authorization ownership.

Before an app sign-in intent exists, a rejected or malformed status read reports
that Amble could not check sign-in availability and continues the existing polling.
It does not claim a browser launch or return failed. Failures after an admitted
intent/owned attempt keep the existing exact-attempt cancellation and sign-in
recovery. This source branch does not establish the cause of installed I04;
the originating typed response/rejection remains an acceptance input.

`native/index.ts` is the UI-free public entry for native viewer composition. It
exports the native owner, injected native ports and strict signal parser without
loading the themed surface. Native ticket/nonce guards accept only the fixed
completion effect for the original document; they expose no general script API.

Existing rendered transport/viewer services remain public through
`app-preview/rendered/index.ts`; restricted recipient services remain under
`client-preview/hosted/index.ts`. Authentication is an optional composition of
those sessions. Ordinary preview viewing and previous-peer response shapes retain
their existing owners.

App integration and required reachable helper configuration are described in
[the feature guide](../../../../../../docs/features/preview-authentication.md).
Current checks and installed/live-provider limitations are recorded in
[the implementation record](../../../../../../docs/implementation/preview-authentication-20261006.md).
