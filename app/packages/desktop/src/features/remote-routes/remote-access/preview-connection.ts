import { pinnedOwnerPreviewOffer } from "@getpaseo/protocol/owner-preview";
import { ownerConnections } from "./store.js";
import { ownerRequest } from "./owner-channel.js";

// COMPAT(previewOverlayDirect): only a host whose authenticated server_info advertises the
// overlay preview listener receives the request field; older hosts keep their strict schema.
const overlayPreviewHosts = new Set<string>();

/** Reads the advertisement from a frame of that host's admitted, pinned owner session. */
export function noteOwnerServerInfo(serverId: string, data: unknown): void {
  if (typeof data !== "string" || !data.includes('"server_info"')) return;
  let frame: {
    type?: unknown;
    message?: {
      type?: unknown;
      payload?: { status?: unknown; features?: { previewOverlayDirect?: unknown } };
    };
  } | null;
  try {
    frame = JSON.parse(data);
  } catch {
    return;
  }
  const payload = frame?.message?.type === "status" ? frame.message.payload : undefined;
  if (frame?.type !== "session" || payload?.status !== "server_info") return;
  if (payload.features?.previewOverlayDirect === true) overlayPreviewHosts.add(serverId);
  else overlayPreviewHosts.delete(serverId);
}

/** Main-only credential lookup for the existing authenticated preview transport. */
export async function remotePreviewConnection(serverId: string) {
  const connection = ownerConnections().find((entry) => entry.offer.serverId === serverId);
  if (!connection) return undefined;
  const isCurrent = () => {
    const current = ownerConnections().find((entry) => entry.offer.serverId === serverId);
    return (
      current?.credential === connection.credential &&
      JSON.stringify(current.offer) === JSON.stringify(connection.offer)
    );
  };
  // Ask the host for its current offer on every open so a relay-paired device
  // learns the host's LAN and overlay endpoints and can prefer direct preview,
  // falling back to relay when neither is reachable.
  const offer = pinnedOwnerPreviewOffer(
    await ownerRequest(
      connection.offer,
      {
        type: "lyre.owner.preview-offer",
        credential: connection.credential,
        ...(overlayPreviewHosts.has(serverId) ? { overlayDirect: true as const } : {}),
      },
      undefined,
      { maxResponseChars: 4096, routes: connection },
    ),
    connection.offer,
  );
  if (!isCurrent()) throw new Error("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  return { ...connection, offer, isCurrent };
}
