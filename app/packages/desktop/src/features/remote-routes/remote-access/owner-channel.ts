import { OWNER_LAN_PATH, type OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { isOwnerLanOffer } from "@getpaseo/protocol/lyre-wire-names";
import { installationIdentity } from "../../pairing/client-identity/index.js";
import { performIdentityOperation } from "@getpaseo/relay/e2ee";
import {
  openDiscoveredOwnerChannel,
  type SavedOwnerRoute,
} from "@getpaseo/client/internal/owner-routing";
import {
  openEncryptedRelayChannel,
  openPinnedEncryptedChannel,
  exchange,
} from "../../../daemon/encrypted-relay.js";
import { selectLanSourceAddress } from "../../../daemon/lan-interface.js";
import { discoverRoutes } from "./route-discovery.js";

/** The addresses saved for a computer beyond the one it was paired with. */
export type SavedOwnerAddresses = Pick<SavedOwnerRoute, "lanOffer" | "overlayOffer" | "relayOffer">;
export function openOwnerChannel(offer: OwnerConnectionOffer, signal?: AbortSignal) {
  if (!("kind" in offer)) return openEncryptedRelayChannel(offer, signal);
  return openPinnedEncryptedChannel(
    offer,
    `ws://${offer.endpoint.address}:${offer.endpoint.port}${OWNER_LAN_PATH}`,
    signal,
    // A LAN source is pinned only for LAN routes. A VPN route must follow the operating
    // system's route to its adapter, even when its address looks like a LAN one (ADR-0323).
    isOwnerLanOffer(offer) ? { localAddress: selectLanSourceAddress(offer.endpoint.address) } : {},
  );
}
export async function ownerRequest(
  offer: OwnerConnectionOffer,
  input: unknown,
  signal?: AbortSignal,
  /** Pass the saved record as `routes` so LAN and overlay are tried before the relay. */
  options?: { maxResponseChars?: number; routes?: SavedOwnerAddresses },
) {
  const body = input && typeof input === "object" ? (input as Record<string, unknown>) : undefined;
  let operation: string | undefined;
  if (body?.type === "lyre.owner.enroll") operation = "owner.enroll";
  else if (body?.type === "lyre.owner.link") operation = "owner.link";
  else if (body?.type === "lyre.owner.account") operation = "owner.account";
  const key = operation ? await installationIdentity() : undefined;
  const routes = options?.routes;
  const channel = routes
    ? await openDiscoveredOwnerChannel(
        {
          offer,
          relayOffer: routes.relayOffer,
          lanOffer: routes.lanOffer,
          overlayOffer: routes.overlayOffer,
        },
        openOwnerChannel,
        discoverRoutes,
        signal,
      )
    : await openOwnerChannel(offer, signal);
  try {
    if (operation && key && body) {
      let authority = body.accessToken;
      if (operation === "owner.enroll") authority = body.code;
      else if (operation === "owner.link") authority = body.credential;
      if (typeof authority !== "string") throw new Error("PAIRING_IDENTITY_DENIED");
      return await performIdentityOperation(
        (value) => exchange(channel, value, options),
        key,
        offer.serverId,
        operation,
        authority,
        body,
      );
    }
    return await exchange(channel, input, options);
  } finally {
    channel.close();
  }
}
