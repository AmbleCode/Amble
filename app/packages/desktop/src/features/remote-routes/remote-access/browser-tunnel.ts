import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { WSTunnelHandshakeResponseSchema } from "@getpaseo/protocol/messages";
import {
  decodeNetworkTunnelFrame,
  NetworkTunnelCloseReason,
  NetworkTunnelFrameType,
} from "@getpaseo/protocol/network-tunnel";
import { localListenOfHostTarget, parseHostTarget } from "@getpaseo/protocol/host-target";
import electronLog from "electron-log/main";
import type { RawData } from "ws";
import {
  openTunnelWireConnection,
  TunnelHandshakeError,
  type BrowserProxyTarget,
  type TunnelWireConnection,
} from "../../browser-proxy/index.js";
import type { TransportWebSocket } from "../../../daemon/local-transport.js";

/**
 * Browser tunnel for paired Amble computers.
 *
 * A paired computer's relay, LAN and overlay doors admit an owner before anything reaches the
 * session server: the first frame must be `lyre.owner.admit` with this device's credential.
 * The default tunnel opener sends `tunnel_hello` as the first frame, which those doors hand to the
 * app-preview door, and its `lyre.preview.denied` reply surfaced as a raw schema error. This
 * opener uses the same authenticated owner channel as the session (`createOwnerRelaySocket`),
 * then sends `tunnel_hello` over it. The host still redeems the single-use ticket and requires
 * `daemon.manage`, so owner admission is added in front of the tunnel's checks, never instead.
 */

const DEFAULT_TIMEOUT_MS = 15_000;

export type OwnerSocketFactory = (
  serverId: string,
  expectedEndpoint?: string,
) => TransportWebSocket;

/**
 * Which door a browser tunnel takes. Amble now sends a host connection string (or a host routed
 * through another daemon); SSH reaches the host's loopback socket and keeps Amble's opener, every
 * other door admits the owner first. A direct socket pins its endpoint, as the session does.
 */
export type BrowserTunnelRoute =
  | { kind: "ssh" }
  | { kind: "routed" }
  | { kind: "direct"; endpoint: string | undefined }
  | { kind: "relay" };

export function classifyBrowserTunnelTarget(target: BrowserProxyTarget): BrowserTunnelRoute {
  if (typeof target !== "string") return { kind: "routed" };
  const parsed = parseHostTarget(target);
  if (parsed.kind === "ssh") return { kind: "ssh" };
  if (parsed.offer) return { kind: "relay" };
  return { kind: "direct", endpoint: localListenOfHostTarget(parsed) ?? undefined };
}

export interface BrowserTunnelOpenInput {
  serverId: string;
  target: BrowserProxyTarget;
  ticket: string;
}

const FAILURE_MESSAGES: Record<string, string> = {
  OWNER_REPAIR_REQUIRED:
    "This device is not paired with that computer. Pair it again to browse through it.",
  OWNER_ACCESS_REVOKED: "That computer removed this device. Pair it again to browse through it.",
  OWNER_ADMISSION_DENIED:
    "That computer did not accept this device. Pair it again to browse through it.",
  PAIRING_REAPPROVAL_REQUIRED:
    "That computer needs to approve this device again before you can browse through it.",
  E2EE_UPDATE_REQUIRED: "Update Amble on that computer to browse through it.",
  OWNER_LAN_UNAVAILABLE: "That computer's local network connection is off. Try again.",
  OWNER_CONNECTION_CLOSED: "The connection to that computer closed. Try again.",
  PREVIEW_DISCONNECTED: "That computer could not be reached. Try again.",
};

/** A short, plain reason for a refused or failed browser tunnel. */
export function describeBrowserTunnelFailure(code: string): string {
  return (
    FAILURE_MESSAGES[code] ??
    `That computer refused the browser tunnel (${code}). Try again, or pair this device again.`
  );
}

function failure(code: string): TunnelHandshakeError {
  return new TunnelHandshakeError(code, describeBrowserTunnelFailure(code));
}

/** Reads the host's reply to `tunnel_hello`; anything else becomes a named, plain failure. */
function readHandshake(text: string) {
  let parsed: unknown;
  try {
    parsed = fromAmbleWire(JSON.parse(text));
  } catch {
    throw failure("TUNNEL_REPLY_INVALID");
  }
  const handshake = WSTunnelHandshakeResponseSchema.safeParse(parsed);
  if (handshake.success) return handshake.data;
  const record = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  const code = typeof record.code === "string" && /^[A-Za-z0-9_]{1,64}$/.test(record.code);
  throw failure(code ? (record.code as string) : "TUNNEL_REPLY_UNEXPECTED");
}

function closeCode(reason: Buffer | string | undefined): string {
  const text = reason === undefined ? "" : reason.toString();
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(text) ? text : "OWNER_CONNECTION_CLOSED";
}

function toBytes(data: RawData): Uint8Array {
  if (Buffer.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (Array.isArray(data)) return new Uint8Array(Buffer.concat(data));
  return new Uint8Array(data);
}

/** Opens a tunnel wire over an owner-admitted socket (admission happens inside the socket). */
export function openOwnerTunnelWire(input: {
  socket: TransportWebSocket;
  ticket: string;
  timeoutMs?: number;
}): Promise<TunnelWireConnection> {
  const { socket, ticket } = input;
  const binaryListeners = new Set<(bytes: Uint8Array) => void>();
  const closeListeners = new Set<(error?: Error) => void>();
  let closed = false;
  let settled = false;

  const notifyClose = (error?: Error) => {
    if (closed) return;
    closed = true;
    for (const listener of closeListeners) listener(error);
    closeListeners.clear();
    binaryListeners.clear();
  };

  return new Promise<TunnelWireConnection>((resolve, reject) => {
    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch {
        // ignore
      }
      notifyClose(error);
      reject(error);
    };
    const timer = setTimeout(
      () => fail(failure("TUNNEL_TIMEOUT")),
      input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    timer.unref?.();

    socket.on("error", (error) => {
      if (!settled) fail(failure(closeCode(error.message)));
      else notifyClose(error);
    });
    socket.on("close", (_code, reason) => {
      const error = failure(closeCode(reason));
      if (!settled) fail(error);
      else notifyClose(error);
    });
    socket.on("message", (data, isBinary) => {
      if (!settled) {
        if (closed) return;
        if (isBinary) {
          fail(failure("TUNNEL_REPLY_UNEXPECTED"));
          return;
        }
        let handshake: ReturnType<typeof readHandshake>;
        try {
          handshake = readHandshake(Buffer.isBuffer(data) ? data.toString("utf8") : String(data));
        } catch (error) {
          fail(error as Error);
          return;
        }
        if (handshake.type === "tunnel_error") {
          fail(new TunnelHandshakeError(handshake.code, handshake.message));
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve({
          ready: {
            maxFramePayloadBytes: handshake.maxFramePayloadBytes,
            initialStreamWindowBytes: handshake.initialStreamWindowBytes,
            initialConnectionWindowBytes: handshake.initialConnectionWindowBytes,
          },
          sendBinary: (bytes) =>
            new Promise<void>((done, refuse) => {
              if (closed || socket.readyState !== 1) {
                refuse(new Error("Browser tunnel is closed"));
                return;
              }
              const frame = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
              socket.send(frame, (err) => {
                if (err) refuse(err);
                else done();
              });
            }),
          onBinary: (handler) => {
            binaryListeners.add(handler);
            return () => binaryListeners.delete(handler);
          },
          onClose: (handler) => {
            if (closed) {
              handler();
              return () => {};
            }
            closeListeners.add(handler);
            return () => closeListeners.delete(handler);
          },
          close: () => {
            if (closed) return;
            // Mark closed first so the socket's own close event is not reported as a failure.
            notifyClose();
            try {
              socket.close();
            } catch {
              // ignore
            }
          },
        });
        return;
      }
      // After the handshake the tunnel is binary-only; text frames are ignored.
      if (!isBinary) return;
      const bytes = toBytes(data);
      for (const listener of binaryListeners) listener(bytes);
    });
    socket.once("open", () => {
      socket.send(JSON.stringify({ type: "tunnel_hello", ticket }), (err) => {
        if (err) fail(failure("OWNER_CONNECTION_CLOSED"));
      });
    });
  });
}

export interface BrowserTunnelLog {
  warn(message: string, details: Record<string, unknown>): void;
}

/** BROWSER_TUNNEL_HOST_UNREACHABLE and so on, from the host's close reason. */
export function browserTunnelCloseCode(reason: NetworkTunnelCloseReason): string {
  const name = NetworkTunnelCloseReason[reason] ?? "UNKNOWN";
  return `BROWSER_TUNNEL_${name.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase()}`;
}

/**
 * A refused browser connection reaches Chromium only as ERR_SOCKS_CONNECTION_FAILED, and the
 * SOCKS listener drops the host's reason. Record which destination failed, the host's reason and
 * message, and any drop of the tunnel, so the failure can be told apart from the desktop log.
 */
export function observeBrowserTunnelWire(
  wire: TunnelWireConnection,
  context: { serverId: string; route: BrowserTunnelRoute["kind"]; log: BrowserTunnelLog },
): TunnelWireConnection {
  const destinations = new Map<number, string>();
  const frameType = (bytes: Uint8Array) => (bytes.byteLength > 1 ? bytes[1] : undefined);
  const decode = (bytes: Uint8Array) => {
    try {
      return decodeNetworkTunnelFrame(bytes);
    } catch {
      return null;
    }
  };
  wire.onBinary((bytes) => {
    if (frameType(bytes) !== NetworkTunnelFrameType.Close) return;
    const frame = decode(bytes);
    if (frame?.type !== "close") return;
    const destination = destinations.get(frame.streamId);
    destinations.delete(frame.streamId);
    if (
      frame.reason === NetworkTunnelCloseReason.Normal ||
      frame.reason === NetworkTunnelCloseReason.RemoteClosed
    )
      return;
    context.log.warn("[browser-proxy] the host closed a browser connection", {
      serverId: context.serverId,
      route: context.route,
      destination: destination ?? null,
      code: browserTunnelCloseCode(frame.reason),
      message: frame.message ?? null,
    });
  });
  wire.onClose((error) => {
    destinations.clear();
    if (!error) return;
    context.log.warn("[browser-proxy] browser tunnel closed", {
      serverId: context.serverId,
      route: context.route,
      code: error instanceof TunnelHandshakeError ? error.code : "BROWSER_TUNNEL_CLOSED",
      error: error.message,
    });
  });
  return {
    ready: wire.ready,
    sendBinary: (bytes) => {
      const type = frameType(bytes);
      if (type === NetworkTunnelFrameType.Open || type === NetworkTunnelFrameType.Close) {
        const frame = decode(bytes);
        if (frame?.type === "open") destinations.set(frame.streamId, `${frame.host}:${frame.port}`);
        else if (frame?.type === "close") destinations.delete(frame.streamId);
      }
      return wire.sendBinary(bytes);
    },
    onBinary: (handler) => wire.onBinary(handler),
    onClose: (handler) => wire.onClose(handler),
    close: () => wire.close(),
  };
}

/**
 * The desktop's tunnel opener. Relay and LAN targets reach a paired computer through owner
 * admission, the same route the session takes; SSH reaches the host's loopback socket and keeps
 * the default opener.
 */
export function createBrowserTunnelOpener(deps: {
  ownerSocket: OwnerSocketFactory;
  openPaseoWire?: typeof openTunnelWireConnection;
  log?: BrowserTunnelLog;
}): (input: BrowserTunnelOpenInput) => Promise<TunnelWireConnection> {
  const openPaseoWire = deps.openPaseoWire ?? openTunnelWireConnection;
  const log = deps.log ?? electronLog;
  return async ({ serverId, target, ticket }) => {
    let wire: TunnelWireConnection;
    const route = classifyBrowserTunnelTarget(target);
    try {
      if (route.kind === "ssh" || route.kind === "routed") {
        wire = await openPaseoWire({ target, ticket });
      } else {
        const expectedEndpoint = route.kind === "direct" ? route.endpoint : undefined;
        wire = await openOwnerTunnelWire({
          socket: deps.ownerSocket(serverId, expectedEndpoint),
          ticket,
        });
      }
    } catch (error) {
      log.warn("[browser-proxy] browser tunnel did not open", {
        serverId,
        route: route.kind,
        code: error instanceof TunnelHandshakeError ? error.code : "BROWSER_TUNNEL_OPEN_FAILED",
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
    return observeBrowserTunnelWire(wire, { serverId, route: route.kind, log });
  };
}
