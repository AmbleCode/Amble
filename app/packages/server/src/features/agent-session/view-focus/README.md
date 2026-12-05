# Agent view focus

Updated 2026-10-16. This feature registers `list_view_targets` and `focus_view`
within the existing opt-in browser-tool catalog. An agent can reveal an existing
workspace browser preview, navigate or scroll that preview, or frame a region in
an already visible live native desktop viewer.

## Public entry and composition

`index.ts` exports `registerViewFocusTools`. The existing
`server/browser-tools/tools.ts` calls it with the injected tool registrar,
`BrowserToolsBroker` and current caller resolver. Browser-tool enablement and the
exact provider's `paseoTools` policy retain their existing catalog owners.
Both tools require a current workspace agent; a mismatched bound caller is denied
before dispatch. Tool availability grants no desktop, app or project access.

The broker sends discovery only to connected clients advertising
`list_view_targets`, remembers each returned target's exact client, and sends
focus only to that client when it advertises `focus_view`. It removes target
affinity on disconnect. Ordinary browser operations skip clients that advertise
only view focus. A missing capable client reports `browser_unsupported`; stale
targets require another discovery call. Discovery fails if a selected client
fails, rather than presenting an incomplete response as a complete list.

## Contract and ownership

The additive protocol entry is
`@getpaseo/protocol/browser-automation/view-focus`, carried by the existing
authenticated browser-automation request/response transport. `targetId` comes
from discovery. `focus_view` accepts at most one of an HTTP(S) `url`, a fresh
browser-snapshot `ref` (`@e…`), or a normalized desktop `region`. Regions must fit
inside the captured image. Client feature owners recheck current host/workspace,
visibility, session and authorization before reporting success.

This module starts no listeners, capture, apps or processes, and owns no viewer
or input lifecycle. Browser guest scope remains with Electron's browser owner;
desktop admission and disposal remain with the live viewer. Native app previews
and operating-system semantic object discovery are outside
this feature.

## Verification

Source tests and acceptance status belong to the
[implementation record](../../../../../../docs/implementation/agent-view-focus-20261016.md)
and [release test ledger](../../../../../../docs/releases/release-test-ledger.md).
Documentation alone does not establish installed or physical-device acceptance.

## Host compatibility

The host advertises optional `server_info.features.viewFocus` when its existing
browser broker is mounted. New clients keep legacy command names in their first
handshake and register focus commands only after this flag and current
`workspace.write` admission. Older clients retain their existing browser methods.
