import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { WebSocket } from "ws";
import { ambleV2RetiredAt, openClientSecureChannel, type Transport } from "@getpaseo/relay/e2ee";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
export interface RelayOffer {
  serverId: string;
  daemonPublicKeyB64: string;
  relayEndpoint: string;
  relayUseTls: boolean;
}

export async function openEncryptedRelayChannel(offer: RelayOffer, signal?: AbortSignal) {
  return openPinnedEncryptedChannel(
    offer,
    buildRelayWebSocketUrl({
      endpoint: offer.relayEndpoint,
      useTls: offer.relayUseTls,
      serverId: offer.serverId,
      role: "client",
    }),
    signal,
  );
}
/**
 * Opens an owner channel with the default secure handshake, which every current host answers. A
 * previous-release host that only speaks endpoint protocol v2 answers that it needs an update, and
 * the connection is then retried once on a fresh socket with v2. Both attempts pin the same host key.
 */
export async function openPinnedEncryptedChannel(
  offer: { serverId: string; daemonPublicKeyB64: string },
  url: string,
  signal?: AbortSignal,
  options?: { localAddress?: string },
) {
  try {
    return await openPinnedEncryptedChannelOnce(offer, url, signal, options, undefined);
  } catch (error) {
    // COMPAT(ambleV2Retirement): after 2026-12-25 the retired protocol is never attempted.
    if (!isUpdateRequired(error) || ambleV2RetiredAt()) throw error;
    signal?.throwIfAborted();
    return openPinnedEncryptedChannelOnce(offer, url, signal, options, "amble-v2");
  }
}
function isUpdateRequired(error: unknown): boolean {
  return error instanceof Error && error.message === "E2EE_UPDATE_REQUIRED";
}
/** The reply a v2-only host sends inside the connection; a relay may replace its close code. */
function isUpdateRequiredReply(text: string): boolean {
  if (text.length > 200) return false;
  try {
    const reply = fromAmbleWire(JSON.parse(text)) as { type?: unknown; code?: unknown } | null;
    return reply?.type === "e2ee_error" && reply.code === "E2EE_UPDATE_REQUIRED";
  } catch {
    return false;
  }
}
async function openPinnedEncryptedChannelOnce(
  offer: { serverId: string; daemonPublicKeyB64: string },
  url: string,
  signal: AbortSignal | undefined,
  options: { localAddress?: string } | undefined,
  peerProtocol: "amble-v2" | undefined,
) {
  signal?.throwIfAborted();
  const socket = new WebSocket(url, {
    perMessageDeflate: false,
    handshakeTimeout: 10000,
    ...(options?.localAddress ? { localAddress: options.localAddress } : {}),
  });
  const transport: Transport = {
    send: (data) =>
      new Promise<void>((resolve, reject) =>
        socket.send(data, (error) => {
          if (error) reject(error);
          else resolve();
        }),
      ),
    close: (code, reason) => socket.close(code, reason),
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  let ready: () => void = () => {};
  let failed: (error: Error) => void = () => {};
  const authenticated = new Promise<void>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  void authenticated.catch(() => {});
  socket.on("message", (data, binary) => {
    if (!peerProtocol && !binary && isUpdateRequiredReply(data.toString())) {
      failed(new Error("E2EE_UPDATE_REQUIRED"));
      socket.close();
      return;
    }
    void transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    });
  });
  socket.on("close", (code, reason) => transport.onclose?.(code, reason.toString()));
  socket.on("error", (error) => transport.onerror?.(error));
  const abort = () => socket.terminate();
  signal?.addEventListener("abort", abort, { once: true });
  socket.once("close", () => signal?.removeEventListener("abort", abort));
  const messages = new Set<(data: string | ArrayBuffer) => void>();
  const pending: Array<string | ArrayBuffer> = [];
  let pendingBytes = 0;
  const closes = new Set<(code: number) => void>();
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
    socket.once("close", () => reject(new Error("PREVIEW_DISCONNECTED")));
  });
  signal?.throwIfAborted();
  const channel = await openClientSecureChannel(transport, {
    daemonPublicKeyB64: offer.daemonPublicKeyB64,
    ...(peerProtocol ? { peerProtocol } : {}),
    events: {
      onopen: ready,
      onmessage: (data) => {
        if (!messages.size) {
          pendingBytes += typeof data === "string" ? Buffer.byteLength(data) : data.byteLength;
          if (pending.length >= 8 || pendingBytes > 262144) {
            socket.terminate();
            return;
          }
          pending.push(data);
          return;
        }
        for (const fn of messages) fn(data);
      },
      onclose: (code) => {
        failed(new Error(code === 4004 ? "E2EE_UPDATE_REQUIRED" : "PREVIEW_DISCONNECTED"));
        for (const fn of closes) fn(code);
      },
      onerror: () => {
        socket.close();
      },
    },
  });
  await authenticated;
  return {
    send: async (data: string | ArrayBuffer) => {
      if (socket.bufferedAmount > 1048576) {
        socket.terminate();
        throw new Error("PREVIEW_BUFFER_LIMIT");
      }
      await channel.send(data);
    },
    close: () => socket.close(),
    message: (fn: (data: string | ArrayBuffer) => void) => {
      messages.add(fn);
      const queued = pending.splice(0);
      pendingBytes = 0;
      queueMicrotask(() => {
        for (const data of queued) {
          if (messages.has(fn)) fn(data);
        }
      });
      return () => messages.delete(fn);
    },
    closed: (fn: (code: number) => void) => {
      closes.add(fn);
      return () => closes.delete(fn);
    },
  };
}
type Channel = Awaited<ReturnType<typeof openEncryptedRelayChannel>>;

export async function encryptedRelayRequest(
  offer: RelayOffer,
  input: unknown,
  signal?: AbortSignal,
  options?: { maxResponseChars?: number },
): Promise<unknown> {
  const channel = await openEncryptedRelayChannel(offer, signal);
  try {
    return await exchange(channel, input, options);
  } finally {
    channel.close();
  }
}
export async function exchange(
  channel: Channel,
  input: unknown,
  options?: { maxResponseChars?: number },
): Promise<unknown> {
  const limit = options?.maxResponseChars ?? 4096;
  if (!Number.isInteger(limit) || limit < 1 || limit > 65536)
    throw new Error("PREVIEW_RESPONSE_LIMIT_INVALID");
  return new Promise((resolve, reject) => {
    const finish = (error: Error | null, value?: unknown) => {
      clearTimeout(timer);
      offMessage();
      offClose();
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => finish(new Error("PREVIEW_CONNECTION_TIMEOUT")), 30000);
    const offClose = channel.closed((code) => finish(new Error(previewCloseReason(code))));
    const offMessage = channel.message((data) => {
      try {
        if (typeof data !== "string" || data.length > limit) throw new Error();
        finish(null, fromAmbleWire(JSON.parse(data)));
      } catch {
        finish(new Error("PREVIEW_RESPONSE_INVALID"));
      }
    });
    void channel.send(JSON.stringify(input)).catch(() => finish(new Error("PREVIEW_DISCONNECTED")));
  });
}

function previewCloseReason(code: number): string {
  if (code === 4004) return "E2EE_UPDATE_REQUIRED";
  // The host uses 4003 for revocation, admission denial, paid-required, and
  // listener withdrawal, and the relay may normalize close reasons. A bare
  // code cannot identify which one, so precise reasons arrive only over the
  // authenticated channel (denial payloads, the revoked message, status polls).
  return "PREVIEW_DISCONNECTED";
}
