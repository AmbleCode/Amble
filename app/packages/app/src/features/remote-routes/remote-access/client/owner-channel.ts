import { OWNER_LAN_PATH, type OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { identityRequest } from "@/features/pairing/client-identity";
import {
  openDiscoveredOwnerChannel,
  type SavedOwnerRoute,
} from "@getpaseo/client/internal/owner-routing";
import {
  openNativeChannel,
  openPinnedEncryptedChannel,
  nativeRequest,
  exchange,
} from "@/utils/native-encrypted-relay";
import { createBrowserLanSocketFactory } from "@/utils/preview-lan-socket.web";
import { discoverNearbyOwnerHosts } from "./native-discovery";

/** The addresses saved for a computer beyond the one it was paired with. */
export type SavedOwnerAddresses = Pick<SavedOwnerRoute, "lanOffer" | "overlayOffer" | "relayOffer">;

/** `browserProof` is for a browser or desktop window, which cannot send the native headers. */
export function openOwnerChannel(
  offer: OwnerConnectionOffer,
  signal?: AbortSignal,
  browserProof?: string,
) {
  if (!("kind" in offer))
    return signal ? openNativeChannel(offer, signal) : openNativeChannel(offer);
  const url = `ws://${offer.endpoint.address}:${offer.endpoint.port}${OWNER_LAN_PATH}`;
  return browserProof
    ? openPinnedEncryptedChannel(
        offer,
        url,
        signal,
        createBrowserLanSocketFactory("owner-lan-v1", browserProof),
      )
    : openPinnedEncryptedChannel(offer, url, signal);
}
export async function ownerRequest(
  offer: OwnerConnectionOffer,
  input: unknown,
  maxResponseChars?: number,
  /** Pass the saved record so LAN and overlay are tried before the relay. */
  routes?: SavedOwnerAddresses,
) {
  const open = () =>
    routes
      ? openDiscoveredOwnerChannel(
          {
            offer,
            relayOffer: routes.relayOffer,
            lanOffer: routes.lanOffer,
            overlayOffer: routes.overlayOffer,
          },
          openOwnerChannel,
          (onUpdate, signal) => discoverNearbyOwnerHosts({ onUpdate, signal }),
        )
      : openOwnerChannel(offer);
  if (
    input &&
    typeof input === "object" &&
    "type" in input &&
    (input.type === "lyre.owner.enroll" ||
      input.type === "lyre.owner.link" ||
      input.type === "lyre.owner.account")
  ) {
    const body = input as Record<string, unknown>,
      operation =
        input.type === "lyre.owner.enroll"
          ? "owner.enroll"
          : input.type === "lyre.owner.link"
            ? "owner.link"
            : "owner.account";
    const authority =
      operation === "owner.enroll"
        ? body.code
        : operation === "owner.link"
          ? body.credential
          : body.accessToken;
    if (typeof authority !== "string") throw new Error("PAIRING_IDENTITY_DENIED");
    return identityRequest(offer.serverId, operation, authority, body, open, (channel, value) =>
      exchange(channel, value, maxResponseChars),
    );
  }
  if (!routes && !("kind" in offer)) return nativeRequest(offer, input, maxResponseChars);
  const channel = await open();
  try {
    return await exchange(channel, input, maxResponseChars);
  } finally {
    channel.close();
  }
}
