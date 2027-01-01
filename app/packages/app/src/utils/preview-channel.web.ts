import { openPreviewChannel } from "./native-encrypted-relay";
import { createPreviewLanSocketFactory } from "./preview-lan-socket.web";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { ownerPreviewLanProof } from "@/features/remote-routes/remote-access/client/browser-lan-proof";

export type WebPreviewChannel = Awaited<ReturnType<typeof openPreviewChannel>>;

/**
 * Open the authenticated preview channel from a browser.
 *
 * Routing, E2EE pinning and relay fallback are the shared implementation the
 * native clients use, so admission cannot drift between the two. A browser
 * prefers the direct route when the offer carries one, presenting the
 * per-invitation LAN bearer (or, for a paired Owner browser, the control
 * connection's timed proof), and falls back to the relay exactly as native does
 * when the host is unreachable on the network. The relay route carries no
 * bearer: its encrypted handshake authenticates the session.
 */
export async function openWebPreviewChannel(
  offer: PreviewOffer,
  signal?: AbortSignal,
  nativeBrowserProof?: string,
): Promise<WebPreviewChannel> {
  const direct = "version" in offer ? offer.direct : undefined;
  let bearer = nativeBrowserProof ?? direct?.browserToken;
  if (!bearer && direct) bearer = await ownerPreviewLanProof(offer);
  return openPreviewChannel(
    offer,
    createPreviewLanSocketFactory("preview-lan-v1", bearer),
    createPreviewLanSocketFactory("preview-lan-v1"),
    signal,
  );
}
