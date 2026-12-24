/**
 * Cloudflare Calls (WebRTC SFU) signaling client.
 *
 * Talks to the relay worker's `/calls/*` gateway (see `calls.ts`), never to
 * Cloudflare directly, so the Calls API token never leaves the worker
 * environment. The gateway is a thin authenticated proxy over the Calls
 * Realtime HTTP API: create a session from an SDP offer, add/close tracks,
 * renegotiate, trickle ICE, and mint short-lived TURN keys.
 *
 * Framework-free: callers inject `fetch` and a base URL. Works in the daemon
 * (undici/global fetch), the browser/Electron app, and worker-side tests.
 */

export interface CallsSessionDescription {
  type: "offer" | "answer";
  sdp: string;
}

export interface CallsLocalTrack {
  location: "local";
  trackName?: string;
  mid?: string;
  /** Optional per-track SDP (e.g. simulcast layers). */
  sdp?: string;
}

export interface CallsRemoteTrack {
  location: "remote";
  sessionId?: string;
  trackName?: string;
  mid?: string;
}

export type CallsTrack = CallsLocalTrack | CallsRemoteTrack;

export interface CallsSessionResult {
  sessionId: string;
  sessionDescription?: CallsSessionDescription;
  tracks?: CallsTrack[];
  iceServers?: CallsIceServer[];
}

export interface CallsIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface CallsTurnKeys {
  turnKeyId?: string;
  iceServers: CallsIceServer[];
}

export type CallsErrorCode =
  | "CALLS_UNCONFIGURED"
  | "CALLS_UNAUTHORIZED"
  | "CALLS_BAD_REQUEST"
  | "CALLS_UPSTREAM_FAILED"
  | "CALLS_UNREACHABLE"
  | "CALLS_TIMEOUT"
  | "CALLS_INVALID_RESPONSE";

export type CallsResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: CallsErrorCode; message?: string };

export interface CallsGatewayClientOptions {
  /** Worker origin or a full `/calls` base, e.g. `https://relay.example` or `https://relay.example/calls`. */
  baseUrl: string;
  /** Optional `CALLS_GATEWAY_TOKEN` the worker may require. Never the Calls API token. */
  gatewayToken?: string;
  /** Live account access installed by the host's trusted local account boundary. TURN only. */
  turnAuthorization?(): { token: string; hostId: string } | null;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export interface CallsGatewayClient {
  readonly baseUrl: string;
  health(): Promise<CallsResult<{ status: "ok" }>>;
  createSession(input: {
    sessionDescription: CallsSessionDescription;
    tracks?: CallsTrack[];
  }): Promise<CallsResult<CallsSessionResult>>;
  addTracks(sessionId: string, tracks: CallsTrack[]): Promise<CallsResult<CallsSessionResult>>;
  closeTracks(sessionId: string, tracks: CallsTrack[]): Promise<CallsResult<CallsSessionResult>>;
  renegotiate(
    sessionId: string,
    sessionDescription: CallsSessionDescription,
  ): Promise<CallsResult<CallsSessionResult>>;
  trickle(
    sessionId: string,
    candidate: {
      candidate: string;
      sdpMid?: string;
      sdpMLineIndex?: number;
      usernameFragment?: string;
    },
  ): Promise<CallsResult<Record<string, never>>>;
  getTurnKeys(): Promise<CallsResult<CallsTurnKeys>>;
}

const DEFAULT_TIMEOUT_MS = 10_000;

function resolveCallsBase(baseUrl: string): string {
  const normalized = baseUrl.trim();
  let end = normalized.length;
  while (end > 0 && normalized[end - 1] === "/") end--;
  const trimmed = normalized.slice(0, end);
  return trimmed.endsWith("/calls") ? trimmed : `${trimmed}/calls`;
}

function errorForStatus(status: number): CallsErrorCode {
  if (status === 401 || status === 403) return "CALLS_UNAUTHORIZED";
  if (status === 503) return "CALLS_UNCONFIGURED";
  if (status === 400 || status === 413 || status === 422) return "CALLS_BAD_REQUEST";
  return "CALLS_UPSTREAM_FAILED";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asSessionResult(value: unknown): CallsSessionResult | null {
  if (!isRecord(value)) return null;
  const sessionId = value.sessionId;
  if (typeof sessionId !== "string" || sessionId.length === 0 || sessionId.length > 256) {
    return null;
  }
  const result: CallsSessionResult = { sessionId };
  const description = value.sessionDescription;
  if (isRecord(description) && typeof description.sdp === "string") {
    const type = description.type === "answer" ? "answer" : "offer";
    result.sessionDescription = { type, sdp: description.sdp };
  }
  if (Array.isArray(value.tracks)) result.tracks = value.tracks as CallsTrack[];
  if (Array.isArray(value.iceServers)) result.iceServers = value.iceServers as CallsIceServer[];
  return result;
}

export function createCallsGatewayClient(options: CallsGatewayClientOptions): CallsGatewayClient {
  const base = resolveCallsBase(options.baseUrl);
  let managedTurnOrigin = false;
  try {
    const url = new URL(base);
    managedTurnOrigin =
      (url.origin === "https://relay.amblecode.com" ||
        url.origin === "https://relay.lyrestudio.net") &&
      url.pathname === "/calls" &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password;
  } catch {
    // Invalid or custom relay addresses never receive an account bearer.
  }
  const doFetch = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  function authorizeTurnRequest(path: string, headers: Record<string, string>): void {
    if (path !== "/turn" || headers.Authorization || !managedTurnOrigin) return;
    const account = options.turnAuthorization?.();
    if (!account) return;
    headers.Authorization = `Bearer ${account.token}`;
    headers["X-Amble-Host-ID"] = account.hostId;
    // COMPAT(ambleWireNames): a pre-rename relay reads the old spelling; remove after 2027-05-16.
    headers["X-Amble-Host-ID"] = account.hostId;
  }

  async function request<T>(
    path: string,
    init: { method?: "GET" | "POST"; body?: unknown; validate?: (value: unknown) => T | null },
  ): Promise<CallsResult<T>> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = options.gatewayToken?.trim();
    if (token) headers.Authorization = `Bearer ${token}`;
    try {
      authorizeTurnRequest(path, headers);
      const method = init.method ?? "POST";
      const requestInit: RequestInit = { method, headers, signal: controller.signal };
      if (init.body !== undefined) requestInit.body = JSON.stringify(init.body);
      else if (method === "POST") requestInit.body = "{}";
      const response = await doFetch(`${base}${path}`, requestInit);
      if (!response.ok) {
        let message: string | undefined;
        try {
          const parsed: unknown = await response.json();
          if (isRecord(parsed) && typeof parsed.error === "string") message = parsed.error;
        } catch {
          // Non-JSON error body: the status code is the signal.
        }
        return {
          ok: false,
          code: errorForStatus(response.status),
          ...(message ? { message } : {}),
        };
      }
      let parsed: unknown = {};
      try {
        parsed = await response.json();
      } catch {
        parsed = {};
      }
      if (init.validate) {
        const value = init.validate(parsed);
        if (value === null) return { ok: false, code: "CALLS_INVALID_RESPONSE" };
        return { ok: true, value };
      }
      return { ok: true, value: parsed as T };
    } catch (error) {
      const aborted = controller.signal.aborted;
      return {
        ok: false,
        code: aborted ? "CALLS_TIMEOUT" : "CALLS_UNREACHABLE",
        ...(error instanceof Error ? { message: error.message } : {}),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    baseUrl: base,
    health: () =>
      request<{ status: "ok" }>("/health", {
        method: "GET",
        validate: (value) => (isRecord(value) && value.status === "ok" ? { status: "ok" } : null),
      }),
    createSession: (input) =>
      request<CallsSessionResult>("/session", {
        method: "POST",
        body: {
          sessionDescription: input.sessionDescription,
          ...(input.tracks ? { tracks: input.tracks } : {}),
        },
        validate: asSessionResult,
      }),
    addTracks: (sessionId, tracks) =>
      request<CallsSessionResult>(`/session/${encodeURIComponent(sessionId)}/tracks/new`, {
        method: "POST",
        body: { tracks },
        validate: asSessionResult,
      }),
    closeTracks: (sessionId, tracks) =>
      request<CallsSessionResult>(`/session/${encodeURIComponent(sessionId)}/tracks/close`, {
        method: "POST",
        body: { tracks },
        validate: asSessionResult,
      }),
    renegotiate: (sessionId, sessionDescription) =>
      request<CallsSessionResult>(`/session/${encodeURIComponent(sessionId)}/renegotiate`, {
        method: "POST",
        body: { sessionDescription },
        validate: asSessionResult,
      }),
    trickle: (sessionId, candidate) =>
      request<Record<string, never>>(`/session/${encodeURIComponent(sessionId)}/trickle`, {
        method: "POST",
        body: { candidate },
      }),
    getTurnKeys: () =>
      request<CallsTurnKeys>("/turn", {
        method: "POST",
        validate: (value) =>
          isRecord(value) && Array.isArray(value.iceServers)
            ? {
                ...(typeof value.turnKeyId === "string" ? { turnKeyId: value.turnKeyId } : {}),
                iceServers: value.iceServers as CallsIceServer[],
              }
            : null,
      }),
  };
}
