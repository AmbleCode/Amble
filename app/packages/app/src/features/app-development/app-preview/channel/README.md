# Public encrypted preview channel composition

This UI-free entry composes existing `utils/native-encrypted-relay.ts` operations
and the existing public owner routing. No crypto, admission or fallback core is
copied. The Node producer supplies explicit bounded socket factories; no global
WebSocket replacement or browser/Electron facade is installed.

## Required parent helper extraction (no SDK change)

Types derive from already-public `PaseoClientConfig['webSocketFactory']` and
`DaemonTransportFactory`; no SDK export or broad compile is required. The existing
utility still imports private SDK transport adapters for its browser/native
defaults. Parent owns that utility. Extract its unchanged implementation into
`app-preview/channel/core.ts`, with a factory receiving these dependencies:

```ts
type WebSocketFactory = NonNullable<PaseoClientConfig["webSocketFactory"]>;
export interface PreviewEncryptedTransportPorts {
  createWebSocketTransportFactory(factory: WebSocketFactory): DaemonTransportFactory;
  nativeWebSocketFactory: WebSocketFactory;
}
export function createPreviewEncryptedChannels(ports: PreviewEncryptedTransportPorts) {
  // Existing openPreviewChannel/openNativeChannel/openRelayChannel/
  // openPinnedEncryptedChannel/exchange/nativeRequest/nativeRequestWithRoute,
  // unchanged algorithm, now closing over the injected transport adapters.
  return {
    openPreviewChannel,
    openNativeChannel,
    openRelayChannel,
    openPinnedEncryptedChannel,
    exchange,
    nativeRequest,
    nativeRequestWithRoute,
  };
}
```

The existing utility retains its private SDK defaults (allowed in the app) and
reexports the same functions from one configured core. For example:

```ts
import { createPreviewEncryptedChannels } from "../features/app-development/app-preview/channel/core";
// Keep existing private default imports in this app-only facade.
const channels = createPreviewEncryptedChannels({
  createWebSocketTransportFactory,
  nativeWebSocketFactory,
});
export const {
  openPreviewChannel,
  openNativeChannel,
  openRelayChannel,
  openPinnedEncryptedChannel,
  exchange,
  nativeRequest,
  nativeRequestWithRoute,
} = channels;
export type { NativeChannel } from "../features/app-development/app-preview/channel/core";
```

Leave all channel/handshake/codec/queue/deadline/close/fallback code unchanged.
Do not redirect private imports with a permissive build alias. The public
channel entry imports only that core and public types/owner routing. The Node
producer supplies its bounded raw WebSocket adapter; it never imports the old
browser facade. Parent owns extraction/source binding and affected helper checks.

`createStudioPreviewChannels` opens saved owner routes through
`openSavedOwnerChannel`, then preview LAN/relay routes through the actual
`openPreviewChannel`. Credentials are sent after routing and encrypted identity
establishment. Owner admission denial cannot retry a new route. Private reader,
saved role/host selection, shell wiring and SecretStorage remain parent-owned.
