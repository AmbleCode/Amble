import type pino from "pino";

/**
 * A Bot's request to ring the Owner's phone while Amble is closed. The phone registers a PushKit
 * token through `register_push_token`; this service keeps those tokens and hands a call request to
 * the relay's VoIP push sender.
 *
 * The relay (private) owns the APNs key, the `apns-topic` (bundle id + `.voip`) and the retry
 * policy; without a sender this service drops the request and says so once. That is deliberate:
 * nothing here can deliver a push by itself, and a stray plain notification must never ring.
 */
export interface VoipRingRequest {
  requestId: string;
  /** Milliseconds since 1970. */
  expiresAt: number;
  /** The Bot's published id, used as the call's handle. */
  botId: string;
  agentId: string;
  name: string;
}

export interface VoipPushMessage {
  requestId: string;
  expiresAt: number;
  botId: string;
  agentId: string;
  name: string;
  /** When the host asked to ring; the phone ignores late pushes. */
  sentAt: number;
}

export type VoipPushSender = (tokens: string[], message: VoipPushMessage) => Promise<void>;

export interface VoipSubscriber {
  principalId?: string | null;
  clientId?: string | null;
}

const TOKEN_PATTERN = /^[0-9a-fA-F]{32,400}$/;
const DEFAULT_LEASE_MS = 48 * 60 * 60 * 1000;

/** Hex `register_push_token` value a phone sends, or null. Never logs the token. */
export function parseVoipToken(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const token = value.trim();
  return TOKEN_PATTERN.test(token) ? token.toLowerCase() : null;
}

export interface VoipRingOptions {
  now?: () => number;
  logger?: Pick<pino.Logger, "warn" | "info">;
  sender?: VoipPushSender;
  leaseMs?: number;
}

export class VoipRingService {
  private readonly entries = new Map<
    string,
    { principalId: string | null; clientId: string | null; at: number }
  >();
  private readonly now: () => number;
  private readonly leaseMs: number;
  private readonly sender: VoipPushSender;
  private warned = false;

  constructor(private readonly options: VoipRingOptions = {}) {
    this.now = options.now ?? Date.now;
    this.leaseMs = options.leaseMs ?? DEFAULT_LEASE_MS;
    this.sender =
      options.sender ??
      (async () => {
        if (!this.warned) {
          this.warned = true;
          this.options.logger?.info(
            { category: "voip_ring_unconfigured" },
            "No VoIP push sender is configured; incoming calls ring open apps only",
          );
        }
      });
  }

  register(value: unknown, subscriber: VoipSubscriber = {}): void {
    const token = parseVoipToken(value);
    if (!token) return;
    this.entries.set(token, {
      principalId: subscriber.principalId ?? null,
      clientId: subscriber.clientId ?? null,
      at: this.now(),
    });
  }

  revoke(value: unknown): void {
    const token = parseVoipToken(value);
    if (token) this.entries.delete(token);
  }

  /** Active tokens, optionally only one principal's devices. Expired leases are dropped. */
  tokensFor(principalId?: string | null): string[] {
    const now = this.now();
    const tokens: string[] = [];
    for (const [token, entry] of this.entries) {
      if (now - entry.at > this.leaseMs) {
        this.entries.delete(token);
        continue;
      }
      if (principalId !== undefined && principalId !== null && entry.principalId !== principalId)
        continue;
      tokens.push(token);
    }
    return tokens;
  }

  async ring(request: VoipRingRequest, principalId?: string | null): Promise<void> {
    const tokens = this.tokensFor(principalId);
    if (tokens.length === 0) return;
    try {
      await this.sender(tokens, { ...request, sentAt: this.now() });
    } catch {
      // A push that could not be sent is a call that keeps ringing open apps; the Bot is not told.
      this.options.logger?.warn({ category: "voip_ring_failed" }, "VoIP push delivery failed");
    }
  }
}
