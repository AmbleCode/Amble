// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/// <reference lib="dom" />
import { WebSocket } from "ws";
import type pino from "pino";
import { buildRelayWebSocketUrl } from "@getpaseo/protocol/daemon-endpoints";
import {
  createInProcessRelayKeeper,
  type RelayKeeper,
} from "../features/remote-routes/relay-keeper/index.js";
import { webSocketProxyAgent } from "./network/index.js";
import { relayHostTokenHeaders } from "./relay-host-token.js";
import type { ExternalSocketMetadata } from "./websocket-server.js";

export interface RelayTransportOptions {
  logger: pino.Logger;
  attachSocket: (ws: RelaySocketLike, metadata?: ExternalSocketMetadata) => Promise<void>;
  relayEndpoint: string; // "host:port"
  relayUseTls: boolean;
  serverId: string;
  /** Proves this host owns its routing id on the relay; sent as headers, never logged. */
  hostResumeToken?: string;
  createWebSocket?: RelayWebSocketFactory;
}

export interface RelayTransportStatus {
  /**
   * `connecting`: the first attempt has not finished, or the relay is waking up.
   * `reconnecting`: a working connection dropped. `error`: the latest attempt failed.
   * The transport keeps retrying in every state.
   */
  state: "connecting" | "connected" | "reconnecting" | "error";
  /** Why the relay is not connected. */
  lastError: string | null;
}

export interface RelayTransportController {
  status: () => RelayTransportStatus;
  stop: () => Promise<void>;
}

export interface RelaySocketLike {
  readyState: number;
  bufferedAmount?: number;
  send: (data: string | Uint8Array | ArrayBuffer, callback?: (error?: Error) => void) => void;
  close: (code?: number, reason?: string) => void;
  terminate: () => void;
  on: (event: "message" | "close" | "error", listener: (...args: unknown[]) => void) => void;
  once: (event: "close" | "error", listener: (...args: unknown[]) => void) => void;
}

interface RelayWebSocketLike extends RelaySocketLike {
  ping: () => void;
  on: (
    event: "open" | "message" | "close" | "error" | "pong",
    listener: (...args: unknown[]) => void,
  ) => void;
}

type RelayWebSocketFactory = (
  url: string,
  options?: { headers?: Record<string, string> },
) => RelayWebSocketLike;

type ControlMessage =
  | { type: "sync"; connectionIds: string[] }
  | { type: "connected"; connectionId: string }
  | { type: "disconnected"; connectionId: string }
  | { type: "ping" }
  | { type: "pong" };

const CONTROL_PING_INTERVAL_MS = 10_000;
const CONTROL_STALE_TIMEOUT_MS = 30_000;
const CONTROL_READY_TIMEOUT_MS = 8_000;
const RELAY_RATE_LIMIT_BASE_BACKOFF_MS = 60_000;
const RELAY_RATE_LIMIT_MAX_BACKOFF_MS = 15 * 60_000;

function isRelayRateLimited(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /unexpected server response:\s*429\b|too many requests/i.test(message);
}

// The relay runs on an on-demand machine. While it cold-starts its edge proxy answers new
// upgrades with 502/503/504 (or resets them). That is "reachable but not ready": retry in 1-3s
// for up to 90s from the first such failure, then fall back to the normal backoff.
const RELAY_WAKING_WINDOW_MS = 90_000;
const RELAY_WAKING_MIN_DELAY_MS = 1_000;
const RELAY_WAKING_MAX_DELAY_MS = 3_000;

export function isRelayWaking(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /unexpected server response:\s*50[234]\b|bad gateway|service unavailable|gateway time-?out|econnreset|socket hang up/i.test(
    message,
  );
}

function relayWakingDelayMs(firstFailureAt: number, now: number): number | null {
  if (now - firstFailureAt >= RELAY_WAKING_WINDOW_MS) return null;
  return Math.round(
    RELAY_WAKING_MIN_DELAY_MS +
      Math.random() * (RELAY_WAKING_MAX_DELAY_MS - RELAY_WAKING_MIN_DELAY_MS),
  );
}
const RELAY_WEBSOCKET_OPTIONS = {
  handshakeTimeout: 10_000,
  perMessageDeflate: false,
  // Node cancels each non-final address when this expires, even if the next
  // address is unreachable. Allow high-latency routes time to connect.
  autoSelectFamilyAttemptTimeout: 5_000,
} as const;

function createDefaultRelayWebSocket(
  url: string,
  options?: { headers?: Record<string, string> },
): RelayWebSocketLike {
  return new WebSocket(url, {
    ...RELAY_WEBSOCKET_OPTIONS,
    ...(options?.headers ? { headers: options.headers } : {}),
    agent: webSocketProxyAgent(url),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function tryParseControlMessage(raw: unknown): ControlMessage | null {
  try {
    let text: string;
    if (typeof raw === "string") {
      text = raw;
    } else if (Buffer.isBuffer(raw)) {
      text = raw.toString("utf8");
    } else {
      text = String(raw);
    }
    const parsed = JSON.parse(text);
    if (!isRecord(parsed)) return null;
    if (parsed.type === "ping") return { type: "ping" };
    if (parsed.type === "pong") return { type: "pong" };
    if (parsed.type === "sync" && Array.isArray(parsed.connectionIds)) {
      const connectionIds = parsed.connectionIds.filter(
        (id: unknown) => typeof id === "string" && id.trim().length > 0,
      );
      return { type: "sync", connectionIds };
    }
    if (
      parsed.type === "connected" &&
      typeof parsed.connectionId === "string" &&
      parsed.connectionId.trim()
    ) {
      return { type: "connected", connectionId: parsed.connectionId.trim() };
    }
    if (
      parsed.type === "disconnected" &&
      typeof parsed.connectionId === "string" &&
      parsed.connectionId.trim()
    ) {
      return { type: "disconnected", connectionId: parsed.connectionId.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

/** Connecting to several addresses fails with an AggregateError that has no message of its own. */
function describeSocketError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (error.message) return error.message;
  if (error instanceof AggregateError && error.errors.length > 0) {
    return describeSocketError(error.errors[0]);
  }
  return error.name;
}

function describeClose(code: unknown, reason: unknown): string {
  const detail = String(reason ?? "").trim();
  return detail
    ? `Relay closed the connection: ${detail} (${String(code)})`
    : `Relay closed the connection (${String(code)})`;
}

export function startRelayTransport({
  logger,
  attachSocket,
  relayEndpoint,
  relayUseTls,
  serverId,
  hostResumeToken,
  createWebSocket = createDefaultRelayWebSocket,
}: RelayTransportOptions): RelayTransportController {
  const relayLogger = logger.child({ module: "relay-transport" });
  const socketOptions = hostResumeToken
    ? { headers: relayHostTokenHeaders(hostResumeToken) }
    : undefined;

  let stopped = false;
  let controlWs: RelayWebSocketLike | null = null;
  let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  let reconnectAttempt = 0;
  let status: RelayTransportStatus = { state: "connecting", lastError: null };
  const dataSockets = new Map<string, RelayKeeper>(); // connectionId -> keeper
  let controlKeepaliveInterval: ReturnType<typeof setInterval> | null = null;
  let controlReadyTimeout: ReturnType<typeof setTimeout> | null = null;
  let controlLastSeenAt = 0;
  let controlConnectionSeq = 0;
  let rateLimitStreak = 0;
  let rateLimitedUntil = 0;
  let controlWakingSince: number | null = null;
  const dataWakingSince = new Map<string, number>(); // connectionId -> first waking failure
  const wantedDataConnections = new Set<string>();
  const dataRetryTimers = new Set<ReturnType<typeof setTimeout>>();

  // The relay answers 429 for per-source admission (Retry-After: 60) and for exhausted
  // allowances. The ws "error" event does not expose response headers, so back off
  // exponentially from the 60s admission window, capped, with jitter.
  const noteRateLimited = (error: unknown, connectionId: number): void => {
    if (!isRelayRateLimited(error)) return;
    rateLimitStreak += 1;
    const baseMs = Math.min(
      RELAY_RATE_LIMIT_MAX_BACKOFF_MS,
      RELAY_RATE_LIMIT_BASE_BACKOFF_MS * 2 ** (rateLimitStreak - 1),
    );
    const retryInMs = Math.round(baseMs * (0.75 + Math.random() * 0.5));
    rateLimitedUntil = Date.now() + retryInMs;
    relayLogger.warn(
      { connectionId, retryInMs, streak: rateLimitStreak },
      "relay_rate_limited_backoff",
    );
  };

  const stop = async (): Promise<void> => {
    stopped = true;
    for (const timer of dataRetryTimers) clearTimeout(timer);
    dataRetryTimers.clear();
    wantedDataConnections.clear();
    if (reconnectTimeout) {
      clearTimeout(reconnectTimeout);
      reconnectTimeout = null;
    }
    if (controlKeepaliveInterval) {
      clearInterval(controlKeepaliveInterval);
      controlKeepaliveInterval = null;
    }
    if (controlReadyTimeout) {
      clearTimeout(controlReadyTimeout);
      controlReadyTimeout = null;
    }
    if (controlWs) {
      try {
        controlWs.close();
      } catch {
        // ignore
      }
      controlWs = null;
    }
    for (const keeper of dataSockets.values()) {
      try {
        keeper.close();
      } catch {
        // ignore
      }
    }
    dataSockets.clear();
  };

  const connectControl = (): void => {
    if (stopped) return;

    const connectionId = ++controlConnectionSeq;
    const url = buildRelayWebSocketUrl({
      endpoint: relayEndpoint,
      useTls: relayUseTls,
      serverId,
      role: "server",
    });
    const socket = createWebSocket(url, socketOptions);
    controlWs = socket;
    let controlConnected = false;
    let failure: string | null = null;

    const markControlReady = () => {
      if (controlWs !== socket) return;
      if (controlConnected) return;
      controlConnected = true;
      reconnectAttempt = 0;
      rateLimitStreak = 0;
      rateLimitedUntil = 0;
      controlWakingSince = null;
      status = { state: "connected", lastError: null };
      if (controlReadyTimeout) {
        clearTimeout(controlReadyTimeout);
        controlReadyTimeout = null;
      }
      relayLogger.info({ connectionId }, "relay_control_connected");
    };

    socket.on("open", () => {
      if (controlWs !== socket) return;

      controlLastSeenAt = Date.now();
      if (controlKeepaliveInterval) {
        clearInterval(controlKeepaliveInterval);
        controlKeepaliveInterval = null;
      }
      if (controlReadyTimeout) {
        clearTimeout(controlReadyTimeout);
        controlReadyTimeout = null;
      }
      controlReadyTimeout = setTimeout(() => {
        if (stopped) return;
        if (controlWs !== socket) return;
        if (controlConnected) return;
        relayLogger.warn(
          { connectionId, waitedMs: CONTROL_READY_TIMEOUT_MS },
          "relay_control_ready_timeout_terminating",
        );
        failure = "Relay accepted the connection but did not respond";
        try {
          socket.terminate();
        } catch {
          // ignore
        }
      }, CONTROL_READY_TIMEOUT_MS);
      controlKeepaliveInterval = setInterval(() => {
        if (stopped) return;
        if (controlWs !== socket) return;
        if (socket.readyState !== WebSocket.OPEN) return;

        const now = Date.now();
        const staleForMs = now - controlLastSeenAt;
        // If the control socket is half-open or silently dropped, ws may never emit "close".
        // Use a WebSocket protocol ping to detect staleness and force a reconnect.
        // Cloudflare's runtime auto-responds to protocol pings at the edge without waking the
        // hibernated relay Durable Object, so this keepalive does not incur DO CPU billing.
        if (staleForMs > CONTROL_STALE_TIMEOUT_MS) {
          relayLogger.warn(
            { staleForMs, connectionId, staleTimeoutMs: CONTROL_STALE_TIMEOUT_MS },
            "relay_control_stale_terminating",
          );
          failure = "Relay stopped responding";
          try {
            socket.terminate();
          } catch {
            // ignore
          }
          return;
        }

        try {
          socket.ping();
        } catch (error) {
          relayLogger.warn({ err: error, connectionId }, "relay_control_ping_send_failed");
          try {
            socket.terminate();
          } catch {
            // ignore
          }
        }
      }, CONTROL_PING_INTERVAL_MS);
      try {
        socket.ping();
      } catch (error) {
        relayLogger.warn({ err: error, connectionId }, "relay_control_ping_send_failed");
        try {
          socket.terminate();
        } catch {
          // ignore
        }
      }
      relayLogger.debug({ connectionId }, "relay_control_open_waiting_for_ready");
    });

    socket.on("close", (code, reason) => {
      if (controlWs !== socket) return;
      relayLogger.warn(
        { code, reason: reason?.toString?.(), connectionId },
        "relay_control_disconnected",
      );
      controlWs = null;
      let state: RelayTransportStatus["state"] = controlConnected ? "reconnecting" : "error";
      // A relay that is still waking up is not a fault yet.
      const waking =
        controlWakingSince !== null && relayWakingDelayMs(controlWakingSince, Date.now()) !== null;
      if (!controlConnected && waking) state = "connecting";
      status = { state, lastError: failure ?? describeClose(code, reason) };
      if (controlKeepaliveInterval) {
        clearInterval(controlKeepaliveInterval);
        controlKeepaliveInterval = null;
      }
      if (controlReadyTimeout) {
        clearTimeout(controlReadyTimeout);
        controlReadyTimeout = null;
      }
      scheduleReconnect();
    });

    socket.on("error", (err) => {
      if (controlWs !== socket) return;
      failure ??= describeSocketError(err);
      relayLogger.warn({ err, connectionId }, "relay_error");
      noteRateLimited(err, connectionId);
      if (!controlConnected && isRelayWaking(err)) {
        controlWakingSince ??= Date.now();
        relayLogger.info({ connectionId }, "relay_waking");
      }
      // close event will schedule reconnect
    });

    socket.on("pong", () => {
      if (controlWs !== socket) return;
      controlLastSeenAt = Date.now();
      relayLogger.debug({ connectionId }, "relay_control_pong_received");
    });

    socket.on("message", (data) => {
      if (controlWs !== socket) return;
      controlLastSeenAt = Date.now();
      const msg = tryParseControlMessage(data);
      if (msg) {
        markControlReady();
      }
      if (!msg) return;
      if (msg.type === "ping") {
        try {
          socket.send(JSON.stringify({ type: "pong", ts: Date.now() }));
        } catch {
          // ignore
        }
        return;
      }
      if (msg.type === "pong") return;
      if (msg.type === "sync") {
        for (const clientConnectionId of msg.connectionIds) {
          ensureClientDataSocket(clientConnectionId);
        }
        return;
      }
      if (msg.type === "connected") {
        ensureClientDataSocket(msg.connectionId);
        return;
      }
      if (msg.type === "disconnected") {
        wantedDataConnections.delete(msg.connectionId);
        dataWakingSince.delete(msg.connectionId);
        const existing = dataSockets.get(msg.connectionId);
        if (existing) {
          try {
            existing.close(1001, "Client disconnected");
          } catch {
            // ignore
          }
          dataSockets.delete(msg.connectionId);
        }
      }
    });
  };

  const scheduleReconnect = (): void => {
    if (stopped) return;
    if (reconnectTimeout) return;

    const wakingDelayMs =
      controlWakingSince === null ? null : relayWakingDelayMs(controlWakingSince, Date.now());
    // A waking relay does not escalate the backoff; the normal schedule resumes after the window.
    if (wakingDelayMs === null) reconnectAttempt += 1;
    const normalDelayMs = wakingDelayMs ?? Math.min(30000, 1000 * reconnectAttempt);
    const rateLimitDelayMs = Math.max(0, rateLimitedUntil - Date.now());
    reconnectTimeout = setTimeout(
      () => {
        reconnectTimeout = null;
        connectControl();
      },
      Math.max(normalDelayMs, rateLimitDelayMs),
    );
  };

  const ensureClientDataSocket = (connectionId: string): void => {
    if (stopped) return;
    if (!connectionId) return;
    wantedDataConnections.add(connectionId);
    if (dataSockets.has(connectionId)) return;

    const url = buildRelayWebSocketUrl({
      endpoint: relayEndpoint,
      useTls: relayUseTls,
      serverId,
      role: "server",
      connectionId,
    });
    const socket = createWebSocket(url, socketOptions);
    const keeper = createInProcessRelayKeeper({ connectionId, socket });
    dataSockets.set(connectionId, keeper);

    let attached = false;
    let failedWaking = false;
    const openTimeout = setTimeout(() => {
      if (stopped) return;
      if (socket.readyState === WebSocket.OPEN) return;
      relayLogger.warn({ connectionId }, "relay_data_open_timeout_terminating");
      try {
        keeper.terminate();
      } catch {
        // ignore
      }
    }, 15_000);

    socket.on("open", () => {
      clearTimeout(openTimeout);
      if (stopped) return;
      dataWakingSince.delete(connectionId);
      relayLogger.info({ connectionId }, "relay_data_connected");
      if (attached) return;
      attached = true;
      const externalMetadata: ExternalSocketMetadata = {
        transport: "relay",
        externalSessionKey: `session:${connectionId}`,
        relayConnectionId: connectionId,
      };
      void attachSocket(keeper.socket, externalMetadata);
    });

    socket.on("close", (code, reason) => {
      clearTimeout(openTimeout);
      relayLogger.warn(
        { code, reason: reason?.toString?.(), connectionId },
        "relay_data_disconnected",
      );
      if (dataSockets.get(connectionId) === keeper) {
        dataSockets.delete(connectionId);
      }
      if (!failedWaking || stopped || !wantedDataConnections.has(connectionId)) return;
      const firstFailureAt = dataWakingSince.get(connectionId);
      const delayMs =
        firstFailureAt === undefined ? null : relayWakingDelayMs(firstFailureAt, Date.now());
      if (delayMs === null) return;
      const timer = setTimeout(() => {
        dataRetryTimers.delete(timer);
        if (wantedDataConnections.has(connectionId)) ensureClientDataSocket(connectionId);
      }, delayMs);
      dataRetryTimers.add(timer);
    });

    socket.on("error", (err) => {
      relayLogger.warn({ err, connectionId }, "relay_data_error");
      if (!attached && isRelayWaking(err)) {
        failedWaking = true;
        if (!dataWakingSince.has(connectionId)) dataWakingSince.set(connectionId, Date.now());
      }
    });
  };

  connectControl();

  return { status: () => status, stop };
}
