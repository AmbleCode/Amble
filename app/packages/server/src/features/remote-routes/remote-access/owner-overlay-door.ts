import type { KeyPair } from "@getpaseo/relay/e2ee";
import type { OwnerOverlayOffer, RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import type { SessionAdmission } from "../../../server/websocket-server.js";
import type { EncryptedRelaySocket } from "../../../server/websocket/encrypted-relay-socket.js";
import type { DirectPairingRequests } from "./direct-requests.js";
import type { RemoteOwnerAdmission } from "./index.js";
import { startOwnerLanListener } from "./owner-lan-listener.js";
import type { OwnerOverlaySelection } from "./overlay-network.js";

/**
 * The reconnect-only door on the overlay adapter: the same pinned encrypted channel, pairing,
 * grants and revocation as every other route, with enrollment refused and no discovery.
 */
export function openOwnerOverlayDoor(deps: {
  keyPair: KeyPair;
  requests: DirectPairingRequests;
  remoteOwner: Pick<RemoteOwnerAdmission, "attach">;
  attachSession: (socket: EncryptedRelaySocket, admission: SessionAdmission) => Promise<void>;
  previewOffer: (options?: { overlayDirect?: boolean }) => PreviewOffer;
  relayOffer: () => RemoteOffer | null;
  overlayOffer: () => OwnerOverlayOffer | null | undefined;
}) {
  return async (selection: OwnerOverlaySelection, onClose: () => void) => {
    let open = true;
    const listener = await startOwnerLanListener({
      selection,
      keyPair: deps.keyPair,
      requests: deps.requests,
      mode: "overlay",
      onClose: () => {
        open = false;
        onClose();
      },
      accept: (socket) => {
        if (!open) {
          socket.close(4003, "OWNER_OVERLAY_UNAVAILABLE");
          return;
        }
        deps.remoteOwner.attach(
          socket,
          (admission) => deps.attachSession(socket, admission),
          () => socket.close(4003, "OWNER_ADMISSION_DENIED"),
          deps.previewOffer,
          deps.relayOffer,
          { allowEnrollment: false, overlayOffer: deps.overlayOffer },
        );
      },
    });
    return listener;
  };
}
