import { createPreviewEncryptedChannels } from "../features/app-development/app-preview/channel/index";
import {
  createWebSocketTransportFactory,
  nativeWebSocketFactory,
} from "@getpaseo/client/internal/daemon-client-websocket-transport";

// Native, browser and editor clients share the same pinning, routing, admission,
// cancellation and frame bounds. This adapter retains the existing defaults.
export const {
  openPreviewChannel,
  openNativeChannel,
  openRelayChannel,
  openPinnedEncryptedChannel,
  exchange,
  nativeRequest,
  nativeRequestWithRoute,
} = createPreviewEncryptedChannels({ createWebSocketTransportFactory, nativeWebSocketFactory });
export type { NativeChannel } from "../features/app-development/app-preview/channel/index";
