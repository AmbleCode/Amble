import { OWNER_LAN_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { createServer, type IncomingMessage } from "node:http";
import { WebSocketServer } from "ws";
import { exportPublicKey, type KeyPair } from "@getpaseo/relay/e2ee";
import { OWNER_LAN_PATH } from "@getpaseo/protocol/owner-lan";
import type { EncryptedRelaySocket } from "../../../server/websocket/encrypted-relay-socket.js";
import type { DirectPairingRequests } from "./direct-requests.js";
import {
  selectedOwnerLan,
  allowsOwnerLanPeer,
  type OwnerLanSelection,
} from "./owner-lan-network.js";
import { ownerOverlayAvailabilityKey, allowsOwnerOverlayPeer } from "./overlay-network.js";
import {
  OWNER_NEARBY_START,
  OWNER_NEARBY_FINISH,
  OWNER_NEARBY_REQUEST,
} from "@getpaseo/protocol/owner-nearby";
import { NearbyOwnerPairing } from "./nearby-pairing.js";
import { nearbyHttp } from "./nearby-http.js";
import type { RemoteAccess } from "./access.js";
import { attachOwnerLanChannel } from "./owner-lan-transport.js";
import { OWNER_ADMISSION_MAX_WIRE_BYTES } from "./owner-lan-limits.js";
import { extractWsBearerProtocol, extractWsBearerToken } from "../../../server/auth.js";

export type OwnerListenerRoute = "request" | "code" | "denied";

/** The origin of the packaged desktop app's window. */
const DESKTOP_APP_ORIGIN = "paseo://app";

function isBrowserOrigin(raw: string): boolean {
  try {
    const origin = new URL(raw);
    return (
      origin.origin === raw &&
      (origin.protocol === "https:" ||
        (origin.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)))
    );
  } catch {
    return false;
  }
}

/**
 * A paired browser's way through a LAN door: a secure or loopback web origin, plus a
 * short-lived proof of a pairing that is still valid, sent as the WebSocket subprotocol.
 * The control listener and the preview listener both use this, so neither admits more.
 * It only opens the upgrade; encryption and admission still follow.
 */
export function allowsPairedBrowser(
  origin: string | undefined,
  protocols: string | undefined,
  pairing: { access: RemoteAccess; serverId: string },
): boolean {
  const proof = extractWsBearerToken(extractWsBearerProtocol(protocols));
  if (typeof origin !== "string" || proof === null || !isBrowserOrigin(origin)) return false;
  return pairing.access.allowsBrowserLanProof(proof, pairing.serverId);
}

/**
 * The overlay listener serves the pinned reconnect path only. Pairing requests,
 * nearby code exchange and notice drains stay on the LAN listener, so overlay
 * reachability can never enroll a device.
 */
export function ownerListenerRoute(input: {
  mode: "lan" | "overlay";
  url: string | undefined;
  pairing: boolean;
}): OwnerListenerRoute {
  if (input.mode === "overlay") return "denied";
  if (
    input.pairing &&
    [OWNER_NEARBY_START, OWNER_NEARBY_FINISH, OWNER_NEARBY_REQUEST].includes(input.url!)
  )
    return "code";
  return input.url === "/api/direct-pairing/request" ? "request" : "denied";
}

/** An independent owner-access setting is required; app-viewer sharing never starts this listener. */
export async function startOwnerLanListener(input: {
  selection: OwnerLanSelection;
  keyPair: KeyPair;
  requests: DirectPairingRequests;
  accept: (socket: EncryptedRelaySocket) => void;
  onClose?: () => void;
  pairing?: { access: RemoteAccess; serverId: string };
  /** A shared-chat guest in a desktop or web app, which is never paired. */
  allowsGuestProof?: (proof: string) => boolean;
  mode?: "lan" | "overlay";
}) {
  const { selection } = input;
  const mode = input.mode ?? "lan";
  const unavailableCode =
    mode === "overlay" ? "OWNER_OVERLAY_UNAVAILABLE" : "OWNER_LAN_UNAVAILABLE";
  const availabilityKey = () =>
    mode === "overlay"
      ? ownerOverlayAvailabilityKey(selection)
      : (() => {
          const lan = selectedOwnerLan(selection);
          return `${lan.network}:${lan.mask}`;
        })();
  const allowsPeer = mode === "overlay" ? allowsOwnerOverlayPeer : allowsOwnerLanPeer;
  const originalKey = availabilityKey();
  let stopped = false;
  let handshakes = 0;
  let attempts = 0;
  let resetAt = 0;
  const pairing =
    mode === "lan" && input.pairing ? new NearbyOwnerPairing(input.pairing.access) : undefined;
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Connection", "close");
    const length = Number(req.headers["content-length"] ?? 0);
    const route = ownerListenerRoute({ mode, url: req.url, pairing: !!pairing });
    const codeExchange = route === "code";
    if (
      !available() ||
      req.method !== "POST" ||
      route === "denied" ||
      req.headers.host !== expectedHost() ||
      req.headers.origin !== undefined ||
      req.headers["content-type"]?.split(";")[0] !== "application/json" ||
      req.headers["transfer-encoding"] !== undefined ||
      !Number.isInteger(length) ||
      length > (codeExchange ? 4096 : 256) ||
      length < 0 ||
      !allowsPeer(selection, req.socket.localAddress, req.socket.remoteAddress)
    ) {
      res.writeHead(404);
      res.end();
      return;
    }
    if (codeExchange) {
      void nearbyHttp(req, res, pairing!);
      return;
    }
    try {
      input.requests.request();
      res.writeHead(202, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ requested: true }));
    } catch {
      res.writeHead(429, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ code: "OWNER_PAIRING_RATE_LIMITED" }));
    }
  });
  server.headersTimeout = 5000;
  server.requestTimeout = 5000;
  server.maxConnections = 272;
  const sockets = new WebSocketServer({
    noServer: true,
    // Let ordered decrypt/admission promises drain between coalesced TCP frames.
    // Keep the existing frame/byte budgets for genuinely backed-up consumers.
    allowSynchronousEvents: false,
    maxPayload: OWNER_ADMISSION_MAX_WIRE_BYTES,
    perMessageDeflate: false,
  });
  function expectedHost() {
    const bound = server.address();
    return bound && typeof bound !== "string" ? `${selection.address}:${bound.port}` : "";
  }
  function available() {
    if (stopped) return false;
    try {
      return availabilityKey() === originalKey;
    } catch {
      return false;
    }
  }
  /** A request with a web origin: a paired browser, or a desktop or web shared-chat guest. */
  function allowsBrowser(req: IncomingMessage): boolean {
    const { origin } = req.headers;
    const proof = extractWsBearerToken(
      extractWsBearerProtocol(req.headers["sec-websocket-protocol"]),
    );
    if (mode !== "lan" || typeof origin !== "string" || proof === null) return false;
    if (
      input.pairing &&
      allowsPairedBrowser(origin, req.headers["sec-websocket-protocol"], input.pairing)
    )
      return true;
    return (
      (isBrowserOrigin(origin) || origin === DESKTOP_APP_ORIGIN) &&
      !!input.allowsGuestProof?.(proof)
    );
  }
  server.on("upgrade", (req, socket, head) => {
    // Android's WebSocket implementation supplies Origin; the native adapter marks
    // that path. A paired browser proves possession of its credential hash for a
    // short time window. This only gates the upgrade; E2EE and admission follow.
    const nativeOrigin =
      req.headers.origin === "lyre://native" &&
      // COMPAT(lyreWireNames): v0.1.11 clients send `x-lyre-native-transport`; remove after 2027-05-16.
      (req.headers["x-amble-native-transport"] ?? req.headers["x-lyre-native-transport"]) ===
        "owner-lan-v1";
    if (Date.now() >= resetAt) {
      attempts = 0;
      resetAt = Date.now() + 10000;
    }
    if (
      !available() ||
      req.method !== "GET" ||
      req.url !== OWNER_LAN_PATH ||
      req.headers.host !== expectedHost() ||
      sockets.clients.size >= 256 ||
      handshakes >= 32 ||
      ++attempts > 256 ||
      !allowsPeer(selection, req.socket.localAddress, req.socket.remoteAddress)
    ) {
      socket.destroy();
      return;
    }
    if (req.headers.origin !== undefined && !nativeOrigin && !allowsBrowser(req)) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      handshakes++;
      void attachOwnerLanChannel(ws, input.keyPair, (encrypted) => {
        if (!available()) {
          encrypted.close(4003, unavailableCode);
          return;
        }
        input.accept(encrypted);
      }).finally(() => {
        handshakes--;
      });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(selection.port ?? 6792, selection.address, () => {
      server.off("error", reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error(unavailableCode);
  const watchdog = setInterval(() => {
    if (!available()) void close();
  }, 1000);
  watchdog.unref();
  async function close() {
    if (stopped) {
      pairing?.close();
      return;
    }
    stopped = true;
    try {
      pairing?.close();
    } finally {
      try {
        input.onClose?.();
      } finally {
        clearInterval(watchdog);
        for (const socket of sockets.clients) socket.terminate();
        sockets.close();
        server.closeAllConnections();
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    }
  }
  return {
    available,
    endpoint: { address: selection.address, port: address.port },
    close,
    nearbyState: (raw: unknown) => {
      if (!pairing || !available()) throw new Error(unavailableCode);
      return pairing.state(raw);
    },
    prepareNearby: async () => {
      if (!pairing || !input.pairing || !available()) throw new Error(unavailableCode);
      return pairing.prepare({
        kind: OWNER_LAN_EMIT,
        serverId: input.pairing.serverId,
        daemonPublicKeyB64: exportPublicKey(input.keyPair.publicKey),
        endpoint: { address: selection.address, port: address.port },
      });
    },
  };
}
