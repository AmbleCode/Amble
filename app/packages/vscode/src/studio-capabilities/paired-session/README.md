# Paired rendered-preview producer

`createStudioPairedOwnerSessionFactory` accepts the actual selected paired
`OwnerConnectionOffer`, optional same-pin saved relay, private `readCredential`,
live `currentAuthority`/`isCurrent`, the real pure `HostedPreviewTransportFactory`,
and optional trusted socket ports for platform composition/fixtures.

The shell also supplies `readRelayOffer` from the existing saved connection owner.
Each explicit preview open reads its current authenticated route and validates
the same host/key pin before attempting LAN or relay. No route or credential is
sent to the renderer.

Only owner/developer authority can begin. No credential read or networking occurs
during construction. Explicit open establishes the pinned encrypted saved owner
route first, then privately reads the credential and sends only the existing
`amble.owner.preview-offer` request. The protocol's existing pinning function checks
the returned preview host/key. The actual existing `openPreviewChannel` supplies
LAN/direct proof/relay routing and the actual pure hosted transport creates the
real session. No new host route, grant, invitation, password or local IPC fallback
is introduced. Every method checks selected/live authority before and after work;
abort, close and withdrawal retire owned encrypted channels/timers. The host still
checks the exact target, credential, project, lease and runtime on every operation.

Node socket factories retain fixed bounds/deadlines and the existing native
origin/transport presentation. Owner credential, pins and routing offers remain
inside Node. Pass the resulting `openOwnerSession` to the existing private
rendered-session wrapper/preview capability bridge, which exposes only pixels,
bounded input and sanitized state to the webview. The parent owns SecretStorage,
selected record/role, shell wiring and SDK aliases/package integration.

The public app `app-preview/channel/index.ts` composes existing crypto helpers.
Its guide names the exact parent-owned SDK/helper public import hunk. Fixture
crypto results are not installed LAN/relay/WebRTC/full-client acceptance.

The parent has adopted the helper extraction and default browser facade; the
app channel/core are now parent-frozen. The Node public constructor is:

```ts
const openOwnerSession = createStudioPairedOwnerSessionFactory({
  offer: selectedPrivateRecord.offer,
  relayOffer: selectedPrivateRecord.relayOffer, // Optional; same host/key required.
  readCredential: () => readSelectedPrivateCredential(),
  currentAuthority: () => selectedLiveAuthority, // owner/developer/viewer/null
  isCurrent: () => sameGeneration && workspaceTrusted && rawBridge.isConnected(),
  createHostedTransport: createHostedPreviewTransport, // pure transport/index
  persistentFrames: actualServerFeatures.previewRenderedPersistentFrames === true,
});
```

Pass `openOwnerSession` to the same rendered lease wrapper used by the local
producer. The parent retains exact selected record/generation and actual host
permission checks; these predicates cannot grant project access. The service
accepts only `{serverId,target:{workspaceId,scriptName},signal}`. Its output is
the real session core guarded around every method, not a fabricated preview.
No optional socket ports are needed in production; fixture ports map advertised
destinations to one ephemeral test server without changing crypto or route owners.

Scoped fixtures use actual generated host keys, real `createDaemonChannel`,
client encrypted channel/direct-proof record owners, actual saved routing and
the real HostedPreviewSession core. They exercise frame/input/state bytes,
wire credential exclusion, wrong encrypted/public offer pins, role/project
denial, no admission fallback, aborted private reads, oversized frames and
host selection changes during capture. A real encrypted fixture is still not
an installed paired-device or physical LAN/relay acceptance receipt.
