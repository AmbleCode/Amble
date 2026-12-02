import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { WebSocket } from "ws";
import {
  ambleV2RetiredAt,
  openClientSecureChannel,
  type Transport,
} from "@getpaseo/relay/e2ee";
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
 * What this device last learned about which handshake a pinned host answers (ADR-0123). Only a
 * hint: a wrong or stale entry costs one extra attempt and never relaxes a check, because every
 * attempt pins the same host key.
 */
export interface ProtocolHintStore {
  /** `paseo` means the host answered E2EE_UPDATE_REQUIRED to v2 and accepted the default handshake. */
  get(hostKey: string): { protocol: "paseo"; recordedAt: number } | undefined;
  set(hostKey: string, hint: { protocol: "paseo"; recordedAt: number } | undefined): void;
}

/** A hint older than this is ignored, so a host that is later updated to speak v2 is retried. */
const PROTOCOL_HINT_TTL_MS = 24 * 60 * 60 * 1000;
const PROTOCOL_HINT_LIMIT = 256;

/** Process-local default. A device-local file store can be passed with `protocolHints`. */
export function createMemoryProtocolHintStore(): ProtocolHintStore {
  const entries = new Map<string, { protocol: "paseo"; recordedAt: number }>();
  return {
    get: (hostKey) => entries.get(hostKey),
    set(hostKey, hint) {
      entries.delete(hostKey);
      if (!hint) return;
      entries.set(hostKey, hint);
      while (entries.size > PROTOCOL_HINT_LIMIT) entries.delete(entries.keys().next().value!);
    },
  };
}

const defaultProtocolHints = createMemoryProtocolHintStore();

/**
 * Device-local hints persisted in one small JSON file. Any read problem (missing, corrupt, wrong
 * shape) means no hint, and a write problem is ignored: the hint is an optimization only.
 */
export function createFileProtocolHintStore(filePath: string): ProtocolHintStore {
  const load = (): Record<string, { protocol: "paseo"; recordedAt: number }> => {
    try {
      const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      const clean: Record<string, { protocol: "paseo"; recordedAt: number }> = {};
      for (const [key, value] of Object.entries(parsed)) {
        const entry = value as { protocol?: unknown; recordedAt?: unknown } | null;
        if (entry?.protocol === "paseo" && typeof entry.recordedAt === "number") {
          clean[key] = { protocol: "paseo", recordedAt: entry.recordedAt };
        }
      }
      return clean;
    } catch {
      return {};
    }
  };
  return {
    get: (hostKey) => load()[hostKey],
    set(hostKey, hint) {
      const entries = load();
      delete entries[hostKey];
      if (hint) entries[hostKey] = hint;
      const keys = Object.keys(entries);
      for (const key of keys.slice(0, Math.max(0, keys.length - PROTOCOL_HINT_LIMIT))) {
        delete entries[key];
      }
      try {
        mkdirSync(path.dirname(filePath), { recursive: true });
        writeFileSync(filePath, JSON.stringify(entries), { mode: 0o600 });
      } catch {
        // The hint is an optimization; losing it only costs one extra attempt.
      }
    },
  };
}

/**
 * Opens an owner channel. Tries Amble endpoint protocol v2 first (every updated and previous-release
 * Amble host admits it); a host that only speaks the earlier secure channel answers with the
 * E2EE_UPDATE_REQUIRED close, and the connection is retried once on a fresh socket with the
 * default (Noise offered, legacy v1 fallback) handshake. Both attempts pin the same host key
 * and neither lowers any authentication check (ADR-0123).
 *
 * After such a retry succeeds, the host is remembered on this device as earlier-channel-only for a day, so
 * the next connection skips the v2 attempt. If the remembered handshake is refused with
 * E2EE_UPDATE_REQUIRED (the host was replaced by a previous-release Amble host), the hint is
 * dropped and v2 is tried; an absent, stale or unreadable hint always means v2 first.
 */
export async function openPinnedEncryptedChannel(
  offer: { serverId: string; daemonPublicKeyB64: string },
  url: string,
  signal?: AbortSignal,
  options?: { localAddress?: string; protocolHints?: ProtocolHintStore },
) {
  const hints = options?.protocolHints ?? defaultProtocolHints;
  const hostKey = `${offer.serverId}:${offer.daemonPublicKeyB64}`;
  const hint = hints.get(hostKey);
  const hinted =
    hint?.protocol === "paseo" &&
    Number.isFinite(hint.recordedAt) &&
    Date.now() - hint.recordedAt >= 0 &&
    Date.now() - hint.recordedAt < PROTOCOL_HINT_TTL_MS;
  // COMPAT(ambleV2Retirement): after 2026-12-25 the retired protocol is never attempted. A
  // v2-only host answers the Noise hello with 4004 E2EE_UPDATE_REQUIRED, which is the update
  // prompt its own client expects.
  const attempts: Array<"amble-v2" | undefined> = ambleV2RetiredAt()
    ? [undefined]
    : hinted
      ? [undefined, "amble-v2"]
      : ["amble-v2", undefined];
  let lastError: unknown;
  for (const [index, protocol] of attempts.entries()) {
    signal?.throwIfAborted();
    try {
      const channel = await openPinnedEncryptedChannelOnce(offer, url, signal, options, protocol);
      if (protocol === undefined && index === 1) {
        hints.set(hostKey, { protocol: "paseo", recordedAt: Date.now() });
      } else if (protocol === "amble-v2" && hint) {
        hints.set(hostKey, undefined);
      }
      return channel;
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "E2EE_UPDATE_REQUIRED") throw error;
      lastError = error;
    }
  }
  throw lastError;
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
  socket.on("message", (data, binary) =>
    transport.onmessage?.({
      data: binary ? Uint8Array.from(data as Buffer).buffer : data.toString(),
      isBinary: binary,
    }),
  );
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
  let ready: () => void = () => {};
  let failed: (error: Error) => void = () => {};
  const authenticated = new Promise<void>((resolve, reject) => {
    ready = resolve;
    failed = reject;
  });
  void authenticated.catch(() => {});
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
        finish(null, JSON.parse(data));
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
