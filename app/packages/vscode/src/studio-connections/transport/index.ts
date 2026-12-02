/**
 * Real Node E2EE transport and owner router, composed from published entries.
 *
 * Nothing here is a stub. `createStudioOwnerRouter()` returns a router wired to:
 *
 * - `@getpaseo/client/owner-routing` for route selection
 *   (`openSavedOwnerChannel`, `openDiscoveredOwnerChannel`,
 *   `probeOwnerDirectRoute`), so the product has exactly one routing policy and
 *   this module adds none.
 * - `@getpaseo/relay/e2ee`'s `createClientChannel` for the host-key handshake,
 *   so the pinned host public key is verified by the existing channel.
 * - `ws` for the socket, opened against one URL with no shell and with no
 *   credential in it.
 *
 * The credential is never in this module. `../service` writes it into the admit
 * frame after the encrypted channel is open, which is what `remote-access`
 * requires.
 */
import { WebSocket } from "ws";
import {
  createClientChannel,
  type EncryptedChannel,
  type Transport as RelayTransport,
} from "@getpaseo/relay/e2ee";
import {
  openDiscoveredOwnerChannel,
  openSavedOwnerChannel,
  probeOwnerDirectRoute,
  type OwnerRouteTimingObserver,
} from "@getpaseo/client/owner-routing";
import type { DaemonTransport } from "@getpaseo/client";
import { OWNER_LAN_PATH, type OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import type {
  OpenPinnedOwnerRoute,
  StudioOwnerDiscovery,
  StudioOwnerRouterPort,
  StudioSavedRoute,
} from "../records";

export { OWNER_LAN_PATH };

/** The existing owner transport's ceiling, so a frame is not refused here only. */
export const MAX_FRAME_BYTES = 32 * 1024 * 1024;

/** Bounds one encrypted handshake, matching the owner's own admission window. */
export const HANDSHAKE_TIMEOUT_MS = 15_000;

/**
 * The one offer-to-URL mapping, delegating to the protocol's own builders.
 * A relay URL never carries a credential, a key or a pairing code.
 */
export function studioOwnerRouteUrl(offer: OwnerConnectionOffer): string {
  if (!("kind" in offer)) {
    return buildRelayWebSocketUrl({
      endpoint: offer.relayEndpoint,
      useTls: offer.relayUseTls,
      serverId: offer.serverId,
      role: "client",
    });
  }
  return `ws://${offer.endpoint.address}:${offer.endpoint.port}${OWNER_LAN_PATH}`;
}

export interface StudioSocketOptions {
  /** Per-socket handshake deadline. A hung endpoint cannot hold a channel open. */
  readonly handshakeTimeoutMs?: number;
  readonly maxPayload?: number;
}

export interface StudioOwnerRouterOptions extends StudioSocketOptions {
  /** Bounded nearby discovery. Omit to use saved routes only. */
  readonly discover?: StudioOwnerDiscovery;
  /** Route-selection timing observer, mirroring the owner router's own port. */
  readonly timing?: OwnerRouteTimingObserver;
}

/**
 * Wraps one `ws` socket in the existing encrypted owner channel and adapts it to
 * `DaemonTransport`. The pinned host public key comes from the offer, so a
 * substituted host fails the handshake instead of being trusted.
 */
export function createEncryptedOwnerChannel(input: {
  url: string;
  daemonPublicKeyB64: string;
  signal?: AbortSignal;
  handshakeTimeoutMs?: number;
  maxPayload?: number;
}): DaemonTransport {
  const socket = new WebSocket(input.url, {
    maxPayload: input.maxPayload ?? MAX_FRAME_BYTES,
    followRedirects: false,
    handshakeTimeout: input.handshakeTimeoutMs ?? HANDSHAKE_TIMEOUT_MS,
  });
  // A socket that fails before the handshake has listeners must not raise an
  // unhandled error event.
  socket.on("error", () => {});

  let channel: EncryptedChannel | null = null;
  let opened = false;
  let closed = false;
  const opens = new Set<() => void>();
  const messages = new Set<(data: unknown, binary: boolean) => void>();
  const errors = new Set<(event?: unknown) => void>();
  const closes = new Set<(event?: unknown) => void>();

  const relay: RelayTransport = {
    send: (data) => {
      if (socket.readyState !== WebSocket.OPEN) return;
      if (typeof data === "string") socket.send(data);
      else if (data instanceof ArrayBuffer) socket.send(new Uint8Array(data));
      else socket.send(data);
    },
    close: (code, reason) => socket.close(code, reason),
    onmessage: null,
    onclose: null,
    onerror: null,
  };

  const emitOpen = () => {
    if (opened || closed) return;
    opened = true;
    for (const handler of Array.from(opens)) handler();
  };
  const emitClose = (event?: unknown) => {
    if (closed) return;
    closed = true;
    input.signal?.removeEventListener("abort", abort);
    try {
      channel?.close();
    } catch {
      /* Already closed. */
    }
    for (const handler of Array.from(closes)) handler(event);
    opens.clear();
    messages.clear();
    errors.clear();
    closes.clear();
  };
  const emitError = (event?: unknown) => {
    for (const handler of Array.from(errors)) handler(event);
  };

  function abort(): void {
    try {
      socket.close(1000, "Studio host switched");
    } catch {
      /* Already closed. */
    }
    emitClose({ code: 1000, reason: "STUDIO_ROUTE_ABORTED" });
  }
  input.signal?.addEventListener("abort", abort, { once: true });

  socket.on("open", () => {
    void (async () => {
      try {
        channel = await createClientChannel(relay, input.daemonPublicKeyB64, {
          onopen: emitOpen,
          onmessage: (data) => {
            if (closed) return;
            const binary = !(typeof data === "string");
            for (const handler of Array.from(messages)) handler(data, binary);
          },
          onclose: (code, reason) => emitClose({ code, reason }),
          onerror: (error) => emitError(error),
        });
        // A channel that finished after an abort must not stay open.
        if (closed) {
          try {
            channel.close();
          } catch {
            /* Already closed. */
          }
        }
      } catch (error) {
        // A handshake failure is an owner denial, not a transport crash. The
        // encryption-update case keeps its own code so it cannot fall back.
        emitError(error);
        emitClose({ code: 4001, reason: "E2EE_HANDSHAKE_FAILED" });
      }
    })();
  });
  socket.on("message", (data: Buffer, isBinary: boolean) => {
    relay.onmessage?.({
      data: isBinary ? new Uint8Array(data) : data.toString("utf8"),
    } as Parameters<NonNullable<RelayTransport["onmessage"]>>[0]);
  });
  socket.on("close", (code, reason) => emitClose({ code, reason: reason.toString() }));
  socket.on("error", (error) => emitError(error));

  return {
    send: (data) => {
      if (!channel) {
        throw Object.assign(new Error("Encrypted channel not ready"), {
          code: "STUDIO_CHANNEL_NOT_READY",
        });
      }
      if (typeof data === "string") {
        void channel.send(data).catch((error: unknown) => emitError(error));
        return;
      }
      // The encrypted channel takes a string or an ArrayBuffer, never a view.
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
      void channel.send(bytes.slice().buffer).catch((error: unknown) => emitError(error));
    },
    close: (code, reason) => {
      if (closed) return;
      closed = true;
      input.signal?.removeEventListener("abort", abort);
      try {
        if (channel) channel.close(code, reason);
        else socket.close(code, reason);
      } catch {
        /* Already closed. */
      }
      for (const handler of Array.from(closes)) handler({ code, reason });
      opens.clear();
      messages.clear();
      errors.clear();
      closes.clear();
    },
    onOpen: (handler) => {
      opens.add(handler);
      if (opened) handler();
      return () => opens.delete(handler);
    },
    onMessage: (handler) => {
      messages.add(handler);
      return () => messages.delete(handler);
    },
    onError: (handler) => {
      errors.add(handler);
      return () => errors.delete(handler);
    },
    onClose: (handler) => {
      closes.add(handler);
      if (closed) handler();
      return () => closes.delete(handler);
    },
  };
}

/**
 * Constructs the real router. Route selection is the owner router's, not this
 * module's: its selectors receive this module's `openPinnedRoute` unchanged.
 */
export function createStudioOwnerRouter(
  options: StudioOwnerRouterOptions = {},
): StudioOwnerRouterPort {
  const openPinnedRoute: OpenPinnedOwnerRoute = (offer, signal) =>
    Promise.resolve(
      createEncryptedOwnerChannel({
        url: studioOwnerRouteUrl(offer),
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        ...(signal ? { signal } : {}),
        ...(options.handshakeTimeoutMs === undefined
          ? {}
          : { handshakeTimeoutMs: options.handshakeTimeoutMs }),
        ...(options.maxPayload === undefined ? {} : { maxPayload: options.maxPayload }),
      }),
    );

  return {
    openPinnedRoute,
    openSaved: (record: StudioSavedRoute, open, signal) =>
      openSavedOwnerChannel(record, open, signal, options.timing),
    openDiscovered: (record, open, discover, signal) =>
      openDiscoveredOwnerChannel(record, open, discover, signal, undefined, options.timing),
    probeDirect: options.discover
      ? (record, open, discover, signal) => probeOwnerDirectRoute(record, open, discover, signal)
      : undefined,
  };
}
