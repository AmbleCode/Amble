import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import {
  PreviewDirectFrames,
  PREVIEW_DIRECT_CHALLENGE,
  PREVIEW_DIRECT_PROOF,
  PREVIEW_DIRECT_ACCEPTED,
} from "@getpaseo/protocol/preview-direct";
import { openClientSecureChannel, type Transport } from "@getpaseo/relay/e2ee";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import {
  PreviewOfferSchema,
  type PreviewOffer as ClientPreviewOffer,
} from "@getpaseo/protocol/client-preview";
import { PreviewDenialSchema } from "@getpaseo/protocol/client-preview";
import { IdentityDeniedSchema } from "@getpaseo/protocol/client-identity";
import type { PaseoClientConfig, DaemonTransportFactory } from "@getpaseo/client";

type WebSocketFactory = NonNullable<PaseoClientConfig["webSocketFactory"]>;
/** The secure channel's refusal when a host answers with legacy endpoint security only. */
const LEGACY_ONLY_HANDSHAKE = "daemon offered only legacy endpoint security";
export interface PreviewEncryptedTransportPorts {
  createWebSocketTransportFactory(factory: WebSocketFactory): DaemonTransportFactory;
  nativeWebSocketFactory: WebSocketFactory;
}

/** Existing native encrypted owner implementation, injected without browser defaults. */
export function createPreviewEncryptedChannels(ports: PreviewEncryptedTransportPorts) {
  const { createWebSocketTransportFactory, nativeWebSocketFactory } = ports;
  /**
   * Routing is selected before any credential is sent, then pinned by the viewer.
   *
   * The two socket factories are injected so native and web share one routing,
   * pinning and fallback implementation. A browser cannot set the native `Origin`
   * override, so it passes a factory that presents the invitation's LAN bearer as
   * a WebSocket subprotocol instead; see `preview-channel.web.ts`.
   */
  async function openPreviewChannel(
    raw: ClientPreviewOffer,
    directSocketFactory: WebSocketFactory,
    relaySocketFactory: WebSocketFactory,
    signal?: AbortSignal,
  ) {
    const offer = PreviewOfferSchema.parse(raw);
    if (!("version" in offer)) return openRelayChannel(offer, relaySocketFactory, signal);
    // Owner preview routing: physical LAN first, then the owner overlay, then the relay. The
    // relay is only for a host that admits it (paid); a Free host refuses it at admission.
    let lastError: unknown;
    for (const route of ["direct", "overlay"] as const) {
      const endpoint = offer[route];
      if (!endpoint) continue;
      // All later lease traffic reuses the returned offer, so it names only the route that
      // connected. Away from home, a kept LAN address would strand an overlay viewer.
      const pinned: typeof offer = {
        ...offer,
        direct: undefined,
        overlay: undefined,
        relay: undefined,
        [route]: endpoint,
      };
      try {
        return await openEncryptedChannel(
          pinned,
          `ws://${endpoint.address}:${endpoint.port}/api/client-preview/direct`,
          directSocketFactory,
          signal,
        );
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED"))
          throw error;
        lastError = error;
      }
    }
    if (!offer.relay)
      throw lastError instanceof Error ? lastError : new Error("PREVIEW_ACCESS_UNAVAILABLE");
    return openRelayChannel(
      {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relay.endpoint,
        relayUseTls: offer.relay.useTls,
      },
      relaySocketFactory,
      signal,
    );
  }

  async function openNativeChannel(raw: ClientPreviewOffer, signal?: AbortSignal) {
    return openPreviewChannel(
      raw,
      nativeLanSocketFactory("preview-lan-v1"),
      nativeWebSocketFactory,
      signal,
    );
  }
  async function openRelayChannel(
    offer: RemoteOffer,
    socketFactory: WebSocketFactory,
    signal?: AbortSignal,
  ) {
    return openEncryptedChannel(
      offer,
      buildRelayWebSocketUrl({
        endpoint: offer.relayEndpoint,
        useTls: offer.relayUseTls,
        serverId: offer.serverId,
        role: "client",
      }),
      socketFactory,
      signal,
    );
  }
  function openPinnedEncryptedChannel(
    offer: { serverId: string; daemonPublicKeyB64: string },
    url: string,
    signal?: AbortSignal,
    socketFactory: WebSocketFactory = nativeLanSocketFactory("owner-lan-v1"),
  ) {
    return openEncryptedChannel(offer, url, socketFactory, signal);
  }
  function nativeLanSocketFactory(kind: "owner-lan-v1" | "preview-lan-v1"): WebSocketFactory {
    // Override Android's automatic HTTP Origin only for a pinned LAN channel.
    // Browser WebSockets cannot set these headers; a browser reaches the same
    // listener through the per-invitation LAN bearer as a WebSocket subprotocol
    // instead, in `preview-lan-socket.web.ts`.
    return (endpoint, options) =>
      nativeWebSocketFactory(endpoint, {
        ...options,
        headers: {
          ...options?.headers,
          Origin: "lyre://native",
          "X-Lyre-Native-Transport": kind,
        },
      });
  }
  async function openEncryptedChannel<T extends { serverId: string; daemonPublicKeyB64: string }>(
    offer: T,
    url: string,
    socketFactory: WebSocketFactory,
    signal?: AbortSignal,
  ) {
    if (signal?.aborted) throw new Error("PREVIEW_DISCONNECTED");
    const base = createWebSocketTransportFactory(socketFactory)({ url });
    const transport: Transport = {
      send: (data) => base.send(data),
      close: (code, reason) => base.close(code, reason),
      onmessage: null,
      onclose: null,
      onerror: null,
    };
    const direct = "version" in offer;
    let frames: PreviewDirectFrames | undefined;
    let proved = false;
    let rejectDirect: (error: Error) => void = () => {};
    const messages = new Set<(data: string | ArrayBuffer) => void>();
    const closes = new Set<(code: number, reason?: string) => void>();
    let closed = false;
    const unbind = [
      base.onMessage((data, isBinary) =>
        transport.onmessage?.({ data: data as string | ArrayBuffer, isBinary }),
      ),
      base.onClose((event) => {
        if (closed) return;
        const code = (event as { code?: number })?.code ?? 0;
        const reason = (event as { reason?: string })?.reason;
        closed = true;
        rejectDirect(new Error(code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED"));
        transport.onclose?.(code, "");
        for (const fn of closes) fn(code, reason);
      }),
      base.onError(() => transport.onerror?.(new Error("PREVIEW_DISCONNECTED"))),
    ];
    function close(code = 1000) {
      if (!closed) {
        closed = true;
        rejectDirect(new Error(code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED"));
        transport.onclose?.(code, "");
        for (const fn of closes) fn(code);
        base.close();
      }
      for (const off of unbind) off();
    }
    const abort = () => close(0);
    signal?.addEventListener("abort", abort, { once: true });
    unbind.push(() => signal?.removeEventListener("abort", abort));
    try {
      await new Promise<void>((resolve, reject) => {
        const disconnected = () => {
          cleanup();
          reject(new Error("PREVIEW_DISCONNECTED"));
        };
        const cleanup = () => {
          clearTimeout(timer);
          offOpen();
          offError();
          closes.delete(disconnected);
        };
        const timer = setTimeout(() => {
          cleanup();
          reject(new Error("PREVIEW_CONNECTION_TIMEOUT"));
        }, 10000);
        const offOpen = base.onOpen(() => {
          cleanup();
          resolve();
        });
        const offError = base.onError(() => {
          cleanup();
          reject(new Error("PREVIEW_DISCONNECTED"));
        });
        closes.add(disconnected);
        if (closed) disconnected();
      });
      let completeDirect: () => void = () => {};
      const authenticated = new Promise<void>((resolve, reject) => {
        completeDirect = resolve;
        rejectDirect = reject;
      });
      // Attach rejection handling immediately; a close can occur while channel creation yields.
      void authenticated.catch(() => {});
      const deadline = direct
        ? setTimeout(() => {
            rejectDirect(new Error("PREVIEW_CONNECTION_TIMEOUT"));
            close(0);
          }, 5000)
        : undefined;
      unbind.push(() => clearTimeout(deadline));
      let channelRef: Awaited<ReturnType<typeof openClientSecureChannel>> | undefined;
      // Noise (protected) endpoint security only. Every host since 0.2.2 answers the Noise
      // hello on the preview, owner LAN and relay routes; a host that offers only the legacy
      // box channel is told to update rather than silently downgraded.
      const channel = await openClientSecureChannel(transport, {
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        minimumMode: "protected",
        events: {
          onopen: () => {
            if (!direct) completeDirect();
          },
          onclose: (code) => {
            rejectDirect(
              new Error(code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED"),
            );
            close(code);
          },
          onmessage: (data) => {
            try {
              if (direct && !frames) {
                if (typeof data !== "string" || data.length > 200)
                  throw new Error("PREVIEW_ACCESS_DENIED");
                const challenge: unknown = fromAmbleWire(JSON.parse(data));
                if (!challenge || typeof challenge !== "object" || Array.isArray(challenge))
                  throw new Error("PREVIEW_ACCESS_DENIED");
                const value = challenge as Record<string, unknown>;
                if (
                  Object.keys(value).length !== 2 ||
                  value.type !== PREVIEW_DIRECT_CHALLENGE ||
                  typeof value.nonce !== "string" ||
                  !channelRef
                )
                  throw new Error("PREVIEW_ACCESS_DENIED");
                frames = new PreviewDirectFrames(value.nonce, "client");
                void channelRef.send(frames.encode(PREVIEW_DIRECT_PROOF)).catch(() => {
                  rejectDirect(new Error("PREVIEW_DISCONNECTED"));
                  close(0);
                });
                return;
              }
              const decoded = frames ? frames.decode(data) : data;
              if (direct && !proved) {
                if (decoded !== PREVIEW_DIRECT_ACCEPTED) throw new Error("PREVIEW_ACCESS_DENIED");
                proved = true;
                clearTimeout(deadline);
                completeDirect();
                return;
              }
              for (const fn of messages) fn(decoded);
            } catch {
              rejectDirect(new Error("PREVIEW_ACCESS_DENIED"));
              close(0);
            }
          },
          onerror: (error) => {
            rejectDirect(
              new Error(
                error?.message === LEGACY_ONLY_HANDSHAKE
                  ? "E2EE_UPDATE_REQUIRED"
                  : "PREVIEW_DISCONNECTED",
              ),
            );
            close(0);
          },
        },
      });
      channelRef = channel;
      if (closed) rejectDirect(new Error("PREVIEW_DISCONNECTED"));
      await authenticated;
      return {
        selectedOffer: offer,
        send: (data: string | ArrayBuffer) => {
          if (closed) return Promise.reject(new Error("PREVIEW_DISCONNECTED"));
          return channel.send(frames ? frames.encode(data) : data);
        },
        close,
        message: (fn: (data: string | ArrayBuffer) => void) => {
          messages.add(fn);
          return () => {
            messages.delete(fn);
          };
        },
        closed: (fn: (code: number, reason?: string) => void) => {
          closes.add(fn);
          if (closed)
            queueMicrotask(() => {
              if (closes.has(fn)) fn(0);
            });
          return () => {
            closes.delete(fn);
          };
        },
      };
    } catch (error) {
      close();
      throw error;
    }
  }
  type PreviewChannel = Awaited<ReturnType<typeof openNativeChannel>>;
  function exchange(
    channel: Pick<PreviewChannel, "closed" | "message" | "send">,
    input: unknown,
    maxResponseChars = 4096,
  ): Promise<unknown> {
    if (!Number.isInteger(maxResponseChars) || maxResponseChars < 1 || maxResponseChars > 65536)
      return Promise.reject(new Error("PREVIEW_RESPONSE_LIMIT_INVALID"));
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error: Error | null, value?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        offMessage();
        offClose();
        if (error) reject(error);
        else resolve(value);
      };
      const timer = setTimeout(() => finish(new Error("PREVIEW_CONNECTION_TIMEOUT")), 30000);
      const offClose = channel.closed((code, reason) =>
        finish(new Error(previewCloseReason(code, reason))),
      );
      const offMessage = channel.message((data) => {
        try {
          if (typeof data !== "string" || data.length > maxResponseChars) throw new Error();
          const response: unknown = fromAmbleWire(JSON.parse(data));
          if (
            response &&
            typeof response === "object" &&
            "type" in response &&
            response.type === "lyre.preview.source-changed"
          ) {
            finish(new Error("PREVIEW_SOURCE_CHANGED"));
            return;
          }
          const denied = PreviewDenialSchema.safeParse(response);
          if (denied.success) {
            finish(new Error(denied.data.code));
            return;
          }
          // Admission denials carry their exact bounded verdict; surface it instead
          // of resolving the envelope, so every caller sees the real reason and not
          // a downstream schema mismatch.
          const identity = IdentityDeniedSchema.safeParse(response);
          if (identity.success) {
            finish(new Error(identity.data.code));
            return;
          }
          // A denial envelope is a denial even when its code is not the expected
          // shape. Fail closed on the type rather than resolving it as data.
          if (
            response !== null &&
            typeof response === "object" &&
            (response as { type?: unknown }).type === "lyre.identity.denied"
          ) {
            finish(new Error("OWNER_ADMISSION_DENIED"));
            return;
          }
          finish(null, response);
        } catch {
          finish(new Error("PREVIEW_RESPONSE_INVALID"));
        }
      });
      void channel
        .send(JSON.stringify(input))
        .catch(() => finish(new Error("PREVIEW_DISCONNECTED")));
    });
  }
  async function nativeRequest(
    offer: ClientPreviewOffer,
    input: unknown,
    maxResponseChars = 4096,
  ): Promise<unknown> {
    const channel = await openNativeChannel(offer);
    try {
      return await exchange(channel, input, maxResponseChars);
    } finally {
      channel.close();
    }
  }

  /** New lease operations return the exact selected route for all later lease traffic. */
  async function nativeRequestWithRoute(offer: ClientPreviewOffer, input: unknown) {
    const channel = await openNativeChannel(offer);
    try {
      return { response: await exchange(channel, input), offer: channel.selectedOffer };
    } finally {
      channel.close();
    }
  }

  function previewCloseReason(code: number, reason?: string): string {
    if (code === 4004) return "E2EE_UPDATE_REQUIRED";
    // The relay keeps the host's close reason text for some routes. Hosts that cannot
    // send a denial message first still close with this exact text when remote viewing
    // is refused, and it only selects a message: it grants or revokes nothing.
    if (code === 4003 && reason === "PREVIEW_PAID_REQUIRED") return reason;
    // The host uses 4003 for revocation, admission denial, paid-required, and
    // listener withdrawal, and the relay may normalize close reasons. A bare
    // code cannot identify which one: only an authenticated revocation or denial
    // message proves the grant was revoked or denied. Status polls revalidate.
    return "PREVIEW_DISCONNECTED";
  }

  return {
    openPreviewChannel,
    openNativeChannel,
    openRelayChannel,
    openPinnedEncryptedChannel,
    exchange,
    nativeRequest,
    nativeRequestWithRoute,
  };
}
export type NativeChannel = Awaited<
  ReturnType<ReturnType<typeof createPreviewEncryptedChannels>["openNativeChannel"]>
>;
