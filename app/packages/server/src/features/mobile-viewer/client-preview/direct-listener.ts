import { createServer } from "node:http";
import { WebSocketServer } from "ws";
import type { KeyPair } from "@getpaseo/relay/e2ee";
import type { PrivatePreviewHost } from "./host.js";
import { extractWsBearerProtocol, extractWsBearerToken } from "../../../server/auth.js";
import {
  selectedPreviewLan,
  allowsPreviewLanPeer,
  selectedPreviewOverlay,
  allowsPreviewOverlayPeer,
  type PreviewLanSelection,
} from "./direct-network.js";
import { attachDirectPreviewChannel } from "./direct-transport.js";

export const DIRECT_PREVIEW_PATH = "/api/client-preview/direct";

/**
 * Whether a browser's WebSocket subprotocol carries this invitation's LAN
 * bearer. The wire format is the daemon's existing `paseo.bearer.<token>`
 * subprotocol, parsed by the same helpers the daemon WebSocket uses, so there
 * is one parser and one format rather than a second one for this listener.
 *
 * Fails closed on a missing, malformed, or differently-prefixed value. Only
 * WebSocket subprotocols carry pending-invitation bearers or timed native
 * app-only proofs. The strict request path does not accept query tokens.
 */
export function allowsBrowserLanPresentation(
  header: string | string[] | undefined,
  host: Pick<PrivatePreviewHost, "access"> &
    Partial<Pick<PrivatePreviewHost, "allowsNativeBrowserLanPresentation">>,
): boolean {
  const candidates: string[] = [];
  for (const value of Array.isArray(header) ? header : [header]) {
    if (typeof value !== "string" || value.length > 4096) continue;
    const protocol = extractWsBearerProtocol(value);
    const token = protocol ? extractWsBearerToken(protocol) : null;
    if (token) candidates.push(token);
  }
  return candidates.some(
    (token) =>
      host.access.allowsBrowserLan(token) ||
      host.allowsNativeBrowserLanPresentation?.(token) === true,
  );
}
export interface DirectPreviewNetworkPolicy {
  validate(selection: PreviewLanSelection): { address: string; network?: number; mask?: number };
  allowsPeer(
    selection: PreviewLanSelection,
    local: string | undefined,
    remote: string | undefined,
  ): boolean;
}

/** This listener never mounts the daemon's privileged Express routes. */
export async function startDirectPreviewListener(
  selection: PreviewLanSelection,
  keyPair: KeyPair,
  host: PrivatePreviewHost,
  /**
   * `overlay` admits RFC 6598 owner-overlay peers (Tailscale-style) on the selected virtual
   * adapter. `lan` keeps the physical RFC 1918 subnet check. Both speak the same encrypted
   * preview protocol and carry the same invitation/native credential requirement.
   */
  mode: "lan" | "overlay" = "lan",
  /**
   * Overlay only: the owner-overlay rule for an Owner-chosen adapter (ADR-0323), injected by the
   * composition. It replaces the auto-detected Tailscale-style check, never the LAN check.
   */
  policy?: DirectPreviewNetworkPolicy,
  /**
   * The composition's rule for a paired Owner's browser, shared with the control listener.
   * Physical LAN only: the control listener admits no browser on the overlay either.
   */
  pairedBrowser?: (origin: string, protocols: string | undefined) => boolean,
) {
  const overlayPolicy = policy ?? {
    validate: selectedPreviewOverlay,
    allowsPeer: allowsPreviewOverlayPeer,
  };
  const validateSelection = mode === "overlay" ? overlayPolicy.validate : selectedPreviewLan;
  const peerAllowed = mode === "overlay" ? overlayPolicy.allowsPeer : allowsPreviewLanPeer;
  const initialSubnet = validateSelection(selection);
  const server = createServer((_request, response) => {
    response.writeHead(404);
    response.end();
  });
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  server.maxConnections = 272;
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 100000,
    perMessageDeflate: false,
  });
  const paired = mode === "lan" ? pairedBrowser : undefined;
  const admitsBrowser = (origin: string | undefined, protocols: string | undefined) =>
    origin !== undefined &&
    (allowsBrowserLanPresentation(protocols, host) || paired?.(origin, protocols) === true);
  let stopped = false;
  let pendingHandshakes = 0;
  let budget = 256;
  let resetAt = Date.now() + 10000;
  server.on("upgrade", (request, socket, head) => {
    // React Native Android adds Origin automatically, so the pinned native
    // channel neutralizes it. A browser cannot set headers, which is why this
    // listener used to refuse every browser outright. Browsers are now admitted
    // only by presenting a live invitation bearer, a timed proof of its enrolled
    // native app-only grant, or the paired browser proof the control listener
    // already accepts, as a WebSocket subprotocol. A page that merely knows the
    // host's address cannot produce any of them. The encrypted
    // admission below is still required before any app data moves, so this
    // replaces the drive-by probe barrier rather than the authentication.
    const origin = request.headers.origin;
    const nativeOrigin =
      origin === "lyre://native" && // COMPAT(lyreWireNames): v0.1.11 clients send `x-lyre-native-transport`; remove after 2027-05-16.
      (request.headers["x-amble-native-transport"] ??
        request.headers["x-lyre-native-transport"]) === "preview-lan-v1";
    const protocols = request.headers["sec-websocket-protocol"];
    const browserLan = !nativeOrigin && admitsBrowser(origin, protocols);
    if (Date.now() >= resetAt) {
      budget = 256;
      resetAt = Date.now() + 10000;
    }
    const bound = server.address();
    const expectedHost =
      bound && typeof bound !== "string" ? `${selection.address}:${bound.port}` : "";
    if (
      request.headers.host !== expectedHost ||
      stopped ||
      request.url !== DIRECT_PREVIEW_PATH ||
      request.method !== "GET" ||
      (origin !== undefined && !nativeOrigin && !browserLan) ||
      sockets.clients.size >= 256 ||
      pendingHandshakes >= 32 ||
      --budget < 0 ||
      !peerAllowed(selection, request.socket.localAddress, request.socket.remoteAddress)
    ) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(request, socket, head, (ws) => {
      pendingHandshakes++;
      void attachDirectPreviewChannel(ws, keyPair, (accepted) =>
        host.attachDirect(accepted),
      ).finally(() => {
        pendingHandshakes--;
      });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(selection.port ?? 6791, selection.address, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  // Re-enable direct admission on every (re)created listener so a previous
  // network-change withdrawal does not permanently fail direct previews closed.
  host.enableDirectSessions();
  const available = () => {
    if (stopped) return false;
    try {
      const current = validateSelection(selection);
      if (current.address !== initialSubnet.address) return false;
      if (mode === "overlay") return true;
      return (
        "network" in current &&
        "network" in initialSubnet &&
        current.network === initialSubnet.network &&
        current.mask === initialSubnet.mask
      );
    } catch {
      return false;
    }
  };
  const watchdog = setInterval(() => {
    if (!available()) void close();
  }, 1000);
  watchdog.unref();
  async function close() {
    if (stopped) return;
    stopped = true;
    clearInterval(watchdog);
    host.revokeDirectSessions();
    for (const socket of sockets.clients) socket.terminate();
    sockets.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  return {
    available,
    endpoint: { kind: "lan-e2ee-v1" as const, address: selection.address, port: address.port },
    close,
  };
}
