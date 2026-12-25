import { createPreviewEncryptedChannels } from "./core";
import { OWNER_LAN_PATH, type OwnerConnectionOffer } from "@amble/protocol/owner-lan";
import type { RemoteOffer } from "@amble/protocol/remote-access";
import { openSavedOwnerChannel } from "@amble/client/owner-routing";
import type { AmbleClientConfig, DaemonTransportFactory } from "@amble/client";
export type StudioPreviewWebSocketFactory = NonNullable<AmbleClientConfig["webSocketFactory"]>;
import type { PreviewOffer } from "@amble/protocol/client-preview";

export { createPreviewEncryptedChannels } from "./core";
export type { NativeChannel } from "./core";
export interface StudioPreviewSocketPorts {
  ownerSocketFactory: StudioPreviewWebSocketFactory;
  directSocketFactory: StudioPreviewWebSocketFactory;
  relaySocketFactory: StudioPreviewWebSocketFactory;
  createWebSocketTransportFactory(factory: StudioPreviewWebSocketFactory): DaemonTransportFactory;
}
/** Public composition entry: actual encrypted channel, direct proof, routing and bounds remain with existing owners. */
export function createStudioPreviewChannels(ports: StudioPreviewSocketPorts) {
  const { openPreviewChannel, openPinnedEncryptedChannel, openRelayChannel, exchange } =
    createPreviewEncryptedChannels({
      createWebSocketTransportFactory: ports.createWebSocketTransportFactory,
      nativeWebSocketFactory: ports.relaySocketFactory,
    });
  const owner = (offer: OwnerConnectionOffer, signal?: AbortSignal) =>
    "kind" in offer
      ? openPinnedEncryptedChannel(
          offer,
          `ws://${offer.endpoint.address}:${offer.endpoint.port}${OWNER_LAN_PATH}`,
          signal,
          ports.ownerSocketFactory,
        )
      : openRelayChannel(offer, ports.relaySocketFactory, signal);
  return {
    openOwner: (offer: OwnerConnectionOffer, signal?: AbortSignal, relayOffer?: RemoteOffer) =>
      openSavedOwnerChannel({ offer, ...(relayOffer ? { relayOffer } : {}) }, owner, signal),
    openPreview: (offer: PreviewOffer, signal?: AbortSignal) =>
      openPreviewChannel(offer, ports.directSocketFactory, ports.relaySocketFactory, signal),
    exchange,
  };
}
