# Authenticated local Studio rendered preview

Source status (2026-10-06): parent host/bootstrap hooks are applied, and the real
protocol-only `app-preview/transport/index.ts` core is extracted. A scoped fixture
passes through actual host lease/rendered owners. Installed acceptance is pending.

`index.ts` owns the new feature. Shared fixed paths/identity/proof payload/ready
contract are in `@getpaseo/protocol/studio-local-preview`. HMAC stays in Node.
The extension imports that protocol entry and UI-free app contracts only; it
does not import this server feature or PrivatePreviewHost/bootstrap types.

## Required parent composition hunks

The parent owns the existing client-preview host and bootstrap. Add this optional
trusted dependency to `PreviewHostDependencies` in `client-preview/host.ts`:

```ts
studioLocal?: {
  authenticate(credential: string, target: PreviewTarget):
    { principalId: string; target: Readonly<PreviewTarget> } | null;
  allows(principalId: string, target: PreviewTarget): boolean;
};
```

In `PrivatePreviewHost.allows`, after stripping the free transport namespace and
before the remote/access branch, use the exact new local namespace:

```ts
if (id.startsWith("studio-local:"))
  return this.dependencies.studioLocal?.allows(id, target) === true;
```

In `authenticateTransport`, before the existing remote/app-only credential path:

```ts
if (transport === "local" && input.remote) {
  const local = this.dependencies.studioLocal?.authenticate(input.credential, input.remote);
  if (local)
    return {
      id: `local:${local.principalId}`,
      target: local.target,
      launchPolicy: "start-or-attach" as const,
    };
}
```

Add this trusted disposal entry (not a request/IPC dispatcher):

```ts
revokeStudioLocalPrincipal(principalId: string): void {
  if (!principalId.startsWith('studio-local:')) return;
  const id = `local:${principalId}`;
  this.sessions.revokePrincipal(id);
  for (const [socket, principal] of this.principals)
    if (principal === id) socket.close(4003, 'PREVIEW_ACCESS_REVOKED');
}
```

These additions do not change remote authentication, `isRemote`, old preview
routes, app-only grants, or pairing storage. The new credential is interpreted
only on an actual local transport and is tied to one explicit target. Existing
host configured-target/resolver/launch/idle/rendered/session checks still run.

In bootstrap, create one `StudioLocalPreviewAuthorities` before composing
`PrivatePreviewHost`, then pass `studioLocal` callbacks through its dependencies:

```ts
import { StudioLocalPreviewAuthorities, mountStudioLocalPreview }
  from '../../features/mobile-viewer/studio-local-preview/index.js';

const studioLocalAuthorities = new StudioLocalPreviewAuthorities();
// Add to PrivatePreviewHost dependencies; preserve every existing field:
studioLocal: {
  authenticate: (credential, target) => studioLocalAuthorities.authenticate(credential, target),
  allows: (principalId, target) => studioLocalAuthorities.allows(principalId, target),
},

// After privatePreview and the actual HTTP server are available:
const disposeStudioLocalPreview = mountStudioLocalPreview(server, {
  identity: { serverId, daemonPublicKeyB64: daemonKeyPair.publicKeyB64 },
  authorities: studioLocalAuthorities,
  readLocalProof: () => localCredential,
  isConfiguredTarget: (target) => previewSources.isConfiguredService(target),
  offer: () => buildRemoteOffer(), // Existing real public identity/routing metadata.
  host: privatePreview,
});

// Normal daemon shutdown, before privatePreview closes:
disposeStudioLocalPreview();
studioLocalAuthorities.close();
```

Use the actual server variable at each existing `mountLocalPreview` mount; do
not start another listener. If bootstrap has an owner IPC sidecar, mount and
dispose the feature on that exact server too using the same authority registry.
The feature itself rejects TCP and browser Origin on every server.
The existing owner offer supplies real public metadata; it is not a claimed
relay connection. The Node producer always opens the selected IPC target.

The parent added optional authenticated `server_info.studioLocalPreview` metadata
`{daemonPublicKeyB64, rendered}`. Only the mounted producer advertises it, with
actual engine availability. Use the root `serverId` plus this public key as the
producer's identity. No invented extra capability flag is used.
Parent owns protocol version/export/build coordination. The existing
`./*` protocol package export already resolves `studio-local-preview`; if an
explicit source entry is needed, use:

```json
"./studio-local-preview": {
  "types": "./dist/studio-local-preview.d.ts",
  "source": "./src/studio-local-preview.ts",
  "default": "./dist/studio-local-preview.js"
}
```

The new module cannot make an old host expose this route. Refused/missing routes
produce `PREVIEW_ACCESS_UNAVAILABLE`; no TCP/remote credential fallback exists.

## Actual boundary

Both fixed paths require actual OS IPC, no browser Origin, the exact pinned
server ID/key, a current HMAC proof bound to path/pin/encoded target/time/nonce,
and a configured target. Proof validation precedes target parsing/dispatch.
Nonces are single use for a bounded window; counters/upgrade deadlines bound
concurrency and replay memory. The private proof and ephemeral credential never
enter browser messages, URLs or logs.

The authority path creates an ephemeral, non-persisted credential and keeps its
owner anchor alive. Closing it revokes the local principal, leases, render engine
and associated child channels. Proof rotation and target withdrawal revoke it.
The data path permits only existing preview open/status/idle/keep-running/close
and rendered open/frame/input/close schemas with that exact credential/target.
It rejects native, desktop, video binding, HTTP connect, build downloads and
arbitrary execution. Existing media/session owners validate source/runtime/lease
identity on every frame/input. Fixed JSON control bounds and existing rendered
frame chunks are preserved. Password/paired authorities cannot enter this route.

## Node producer and type isolation

`vscode/src/studio-capabilities/local-session/index.ts` exposes
`createStudioLocalOwnerSessionFactory`. Inject the selected local connection,
verified identity, current-selection predicate, parent-owned proof reader and
the real existing `HostedPreviewTransportFactory`. The resulting `openOwnerSession`
returns an actual `HostedPreviewSession` from that factory, with its close owning
the anchor. No proof reads occur during construction/activation. Every channel
rereads proof for the exact selected home/listen and uses a fresh nonce/MAC.

The parent now supplies the runtime through `app-preview/transport/index.ts`,
the existing protocol-only core with required ports. The old browser wrapper
retains defaults and later authentication changes; do not import it or the
rendered barrel into the extension. Node code here
imports only `app-preview/contracts` for structural types and public protocol
contracts; it does not require React, JSX or `@/` aliases.

Parent type-only reexports: `remote-studio.tsx` imports/reexports RemoteStudioBridge
from `./contracts`; `hosted-transport.ts` imports/reexports its moved interface
types from `./contracts` instead of exposing inferred runtime import graphs.
The contracts retain the later owner's optional authentication methods. Do not
remove or alter that owner's runtime behavior; auth operations on this fixed
local route remain unsupported until separately qualified.

The raw bridge provides Node-only `getServerInfo`, `isConnected` and optional
`onServerInfo` observation after hello. For a local selection and actual
`info.studioLocalPreview?.rendered === true`, use
`identity = {serverId: info.serverId, daemonPublicKeyB64: info.studioLocalPreview.daemonPublicKeyB64}`.
Bind `isCurrent` to this selected generation and live bridge; inject the parent's
proof reader and actual core `createHostedPreviewTransport`. Wrap the factory
with `createStudioHostedRenderedSessionFactory` for the named preview bridge.
Dispose that bridge before replacing the selected epoch. Absent old-host metadata
stays unavailable; never synthesize a key or assign local authority to other modes.
