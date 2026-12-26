import type { CallsGatewayClient, CallsIceServer } from "@getpaseo/relay/calls-client";
import { StreamIceServerSchema, type StreamIceServer } from "@getpaseo/protocol/remote-desktop";

/**
 * Daemon-side media relay service for the Cloudflare Calls (WebRTC SFU) path.
 *
 * Implements the `media.relay.*` RPC semantics defined in
 * `@getpaseo/protocol/messages`: the app asks the daemon for gateway config,
 * offers SDP, trickles ICE, and closes. The daemon brokers every call through
 * the relay worker's `/calls/*` gateway, so the Calls API token never leaves
 * the worker and the daemon never handles plaintext media.
 *
 * Local/direct/preview WebSocket paths stay the fallback: when no gateway is
 * configured the service reports `unavailable` and the client keeps its
 * existing transport. Sessions are capped and self-expire so a dropped client
 * cannot leak SFU sessions.
 */

export interface MediaRelayConfigResult {
  status: "available" | "unavailable";
  /** HTTP origin of the relay Calls gateway; diagnostics only, never a secret. */
  gateway?: string;
  appId?: string;
  reason?: string;
}

export interface MediaRelaySessionResult {
  status: "ok" | "error";
  sessionId?: string;
  sdp?: string;
  iceServers?: CallsIceServer[];
  reason?: string;
}

export interface MediaRelayServiceDependencies {
  calls: CallsGatewayClient | null;
  gatewayOrigin: string;
  appId?: string;
  now?: () => number;
  sessionTtlMs?: number;
  turnCacheTtlMs?: number;
}

const DEFAULT_SESSION_TTL_MS = 30 * 60_000;
const DEFAULT_TURN_CACHE_TTL_MS = 5 * 60_000;
const MAX_SESSIONS = 512;

interface Entry {
  sessionId: string;
  expiresAt: number;
  cancelExpiry: () => void;
}

function reasonForError(code: string): string {
  if (code === "CALLS_UNCONFIGURED") return "MEDIA_RELAY_UNCONFIGURED";
  if (code === "CALLS_UNAUTHORIZED") return "MEDIA_RELAY_UNAUTHORIZED";
  if (code === "CALLS_BAD_REQUEST") return "MEDIA_RELAY_BAD_REQUEST";
  return "MEDIA_RELAY_UPSTREAM_FAILED";
}

export class MediaRelayService {
  private readonly entries = new Map<string, Entry>();
  private available: boolean;
  private closed = false;
  private turnServers: { value: StreamIceServer[]; expiresAt: number } | null = null;
  private turnServersPending: Promise<StreamIceServer[]> | null = null;
  private probePending: Promise<boolean> | null = null;

  constructor(private readonly dependencies: MediaRelayServiceDependencies) {
    // Advertise only after a successful gateway probe; `probe()` is called at
    // bootstrap and on the first `getConfig()` when still unconfirmed.
    this.available = false;
  }

  /** Synchronous gate for `server_info.features.mediaRelay`. */
  isConfigured(): boolean {
    return this.available && !this.closed;
  }

  /** Refresh availability from the gateway health route; safe to call repeatedly. */
  async probe(): Promise<boolean> {
    const calls = this.dependencies.calls;
    if (!calls) {
      this.available = false;
      return false;
    }
    if (this.closed) return false;
    if (this.probePending) return this.probePending;
    let pending: Promise<boolean>;
    pending = calls
      .health()
      .catch(() => null)
      .then((result) => {
        if (!this.closed) this.available = result?.ok === true;
        return this.available;
      })
      .finally(() => {
        if (this.probePending === pending) this.probePending = null;
      });
    this.probePending = pending;
    return pending;
  }

  async getConfig(): Promise<MediaRelayConfigResult> {
    if (!this.dependencies.calls) {
      return { status: "unavailable", reason: "MEDIA_RELAY_UNCONFIGURED" };
    }
    if (!this.available) await this.probe();
    if (!this.available) {
      return { status: "unavailable", reason: "MEDIA_RELAY_UNCONFIGURED" };
    }
    return {
      status: "available",
      gateway: this.dependencies.gatewayOrigin,
      ...(this.dependencies.appId ? { appId: this.dependencies.appId } : {}),
    };
  }

  private now(): number {
    return (this.dependencies.now ?? Date.now)();
  }

  private copyTurnServers(servers: readonly StreamIceServer[]): StreamIceServer[] {
    return servers.map((server) => ({
      ...server,
      ...(Array.isArray(server.urls) ? { urls: [...server.urls] } : {}),
    }));
  }

  private async loadTurnServers(): Promise<StreamIceServer[]> {
    const calls = this.dependencies.calls;
    if (!calls || this.closed) return [];
    if (!this.available && !(await this.probe())) return [];
    const result = await calls.getTurnKeys().catch(() => null);
    if (!result?.ok || this.closed) return [];
    const servers = result.value.iceServers.slice(0, 8).flatMap((server) => {
      const parsed = StreamIceServerSchema.safeParse(server);
      if (!parsed.success) return [];
      const urls = Array.isArray(parsed.data.urls) ? parsed.data.urls : [parsed.data.urls];
      return urls.every((url) => /^(stun|stuns|turn|turns):/i.test(url)) ? [parsed.data] : [];
    });
    if (servers.length > 0) {
      this.turnServers = {
        value: servers,
        expiresAt: this.now() + (this.dependencies.turnCacheTtlMs ?? DEFAULT_TURN_CACHE_TTL_MS),
      };
    }
    return servers;
  }

  /** Short-lived TURN credentials from Amble's existing relay when provisioned. */
  async getTurnServers(): Promise<StreamIceServer[]> {
    if (!this.dependencies.calls || this.closed) return [];
    if (this.turnServers && this.now() < this.turnServers.expiresAt) {
      return this.copyTurnServers(this.turnServers.value);
    }
    if (this.turnServersPending) {
      return this.copyTurnServers(await this.turnServersPending);
    }
    const pending = this.loadTurnServers();
    this.turnServersPending = pending;
    try {
      return this.copyTurnServers(await pending);
    } finally {
      if (this.turnServersPending === pending) this.turnServersPending = null;
    }
  }

  async openSession(input: { sdp?: string; sessionId?: string }): Promise<MediaRelaySessionResult> {
    const calls = this.dependencies.calls;
    if (!calls) return { status: "error", reason: "MEDIA_RELAY_UNCONFIGURED" };
    if (!input.sdp) return { status: "error", reason: "MEDIA_RELAY_BAD_REQUEST" };

    if (input.sessionId) {
      const entry = this.entries.get(input.sessionId);
      if (!entry) return { status: "error", reason: "MEDIA_RELAY_NO_SESSION" };
      const result = await calls.renegotiate(input.sessionId, { type: "offer", sdp: input.sdp });
      if (!result.ok) return { status: "error", reason: reasonForError(result.code) };
      return {
        status: "ok",
        sessionId: result.value.sessionId,
        ...(result.value.sessionDescription ? { sdp: result.value.sessionDescription.sdp } : {}),
        ...(result.value.iceServers ? { iceServers: result.value.iceServers } : {}),
      };
    }

    if (this.closed || this.entries.size >= MAX_SESSIONS) {
      return { status: "error", reason: "MEDIA_RELAY_UNAVAILABLE" };
    }
    const result = await calls.createSession({
      sessionDescription: { type: "offer", sdp: input.sdp },
    });
    if (!result.ok) return { status: "error", reason: reasonForError(result.code) };
    const answer = result.value.sessionDescription;
    if (!answer || answer.type !== "answer") {
      return { status: "error", reason: "MEDIA_RELAY_UPSTREAM_FAILED" };
    }
    this.track(result.value.sessionId);
    return {
      status: "ok",
      sessionId: result.value.sessionId,
      sdp: answer.sdp,
      ...(result.value.iceServers ? { iceServers: result.value.iceServers } : {}),
    };
  }

  async trickle(input: { sessionId: string; candidate: string }): Promise<boolean> {
    const calls = this.dependencies.calls;
    if (!calls || !this.entries.has(input.sessionId)) return false;
    let candidate: unknown;
    try {
      candidate = JSON.parse(input.candidate);
    } catch {
      return false;
    }
    if (typeof candidate !== "object" || candidate === null) return false;
    const result = await calls
      .trickle(input.sessionId, candidate as { candidate: string })
      .catch(() => ({ ok: false as const, code: "CALLS_UNREACHABLE" as const }));
    return result.ok;
  }

  async close(sessionId: string | null | undefined): Promise<void> {
    if (!sessionId) return;
    const entry = this.entries.get(sessionId);
    if (!entry) return;
    this.entries.delete(sessionId);
    entry.cancelExpiry();
    await this.dependencies.calls?.closeTracks(sessionId, []).catch(() => undefined);
  }

  dispose(): void {
    this.closed = true;
    for (const entry of this.entries.values()) entry.cancelExpiry();
    this.entries.clear();
    this.turnServers = null;
    this.turnServersPending = null;
    this.probePending = null;
    this.available = false;
  }

  private track(sessionId: string): void {
    const ttl = this.dependencies.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
    const timer = setTimeout(() => {
      void this.close(sessionId);
    }, ttl);
    timer.unref?.();
    this.entries.set(sessionId, {
      sessionId,
      expiresAt: (this.dependencies.now ?? Date.now)() + ttl,
      cancelExpiry: () => clearTimeout(timer),
    });
  }
}
