import type { PreviewOffer } from "@getpaseo/protocol/client-preview";

interface CurrentPreviewOfferInput {
  serverId: string;
  daemonPublicKeyB64: string;
  direct?: Extract<PreviewOffer, { version: 2 }>["direct"];
  overlay?: Extract<PreviewOffer, { version: 2 }>["overlay"];
  relayAllowed: boolean;
  relayControlReady: boolean;
  relayEndpoint: string;
  relayUseTls: boolean;
}

/** Never issue a relay-only invitation unless the host control channel is ready. */
export function buildCurrentPreviewOffer(input: CurrentPreviewOfferInput): PreviewOffer {
  const relayReady = input.relayAllowed && input.relayControlReady;
  const relay = { endpoint: input.relayEndpoint, useTls: input.relayUseTls };
  if (input.direct || input.overlay)
    return {
      version: 2,
      serverId: input.serverId,
      daemonPublicKeyB64: input.daemonPublicKeyB64,
      ...(input.direct ? { direct: input.direct } : {}),
      ...(input.overlay ? { overlay: input.overlay } : {}),
      ...(relayReady ? { relay } : {}),
    };
  if (!relayReady) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  return {
    serverId: input.serverId,
    daemonPublicKeyB64: input.daemonPublicKeyB64,
    relayEndpoint: relay.endpoint,
    relayUseTls: relay.useTls,
  };
}

/**
 * Offer for minting an invitation. With no direct route and the owner's Web Access off, say so
 * specifically, before anything is minted; every other failure keeps its existing code.
 */
export function buildApprovalPreviewOffer(
  input: CurrentPreviewOfferInput & { webAccessEnabled: boolean },
): PreviewOffer {
  if (!input.direct && !input.webAccessEnabled) throw new Error("WEB_ACCESS_UNAVAILABLE");
  return buildCurrentPreviewOffer(input);
}
