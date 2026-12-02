import { randomBytes } from "node:crypto";
import type { StreamGrant } from "@getpaseo/protocol/remote-desktop";

export interface StreamLeaseTarget {
  sourceId: string;
  grant: StreamGrant;
}

export interface StreamSourceHandle {
  /** Opaque source identity, echoed back for binding checks. Never parsed. */
  sourceId: string;
}

interface Dependencies {
  allows(principalId: string, target: StreamLeaseTarget): boolean;
  /** Null (or id mismatch) fails closed: no whole-desktop fallback. */
  resolveSource(sourceId: string): StreamSourceHandle | null;
  now(): number;
  schedule(expire: () => void, delayMs: number): () => void;
  /** Fires for every lease teardown (explicit, expiry, or authority loss). */
  onRevoke?(token: string): void;
}

interface Session {
  principalId: string;
  target: StreamLeaseTarget;
  source: StreamSourceHandle;
  expiresAt: number;
  controller: AbortController;
  cancelExpiry(): void;
}

export class StreamAccessDenied extends Error {
  constructor() {
    super("Stream access is unavailable");
    this.name = "StreamAccessDenied";
  }
}

const LEASE_MS = 300000;
const MAX_SESSIONS = 256;

/** Private stream leases. Same shape as PreviewSessions, scoped to opaque sources. */
export class StreamRelaySessions {
  private readonly sessions = new Map<string, Session>();
  private closed = false;

  constructor(private readonly dependencies: Dependencies) {}

  issue(input: { principalId: string; target: StreamLeaseTarget }): {
    token: string;
    expiresAt: number;
  } {
    for (const [token, session] of this.sessions)
      if (this.dependencies.now() >= session.expiresAt) this.revoke(token);
    if (this.closed || this.sessions.size >= MAX_SESSIONS) throw new StreamAccessDenied();
    const target = Object.freeze({ ...input.target });
    if (!this.dependencies.allows(input.principalId, target)) throw new StreamAccessDenied();
    const source = this.dependencies.resolveSource(target.sourceId);
    if (!source || source.sourceId !== target.sourceId) throw new StreamAccessDenied();
    const token = randomBytes(32).toString("base64url");
    const expiresAt = this.dependencies.now() + LEASE_MS;
    const cancelExpiry = this.dependencies.schedule(() => this.revoke(token), LEASE_MS);
    this.sessions.set(token, {
      principalId: input.principalId,
      target,
      source: Object.freeze({ ...source }),
      expiresAt,
      controller: new AbortController(),
      cancelExpiry,
    });
    return { token, expiresAt };
  }

  resolve(input: { principalId: string; token: string; target?: StreamLeaseTarget }): {
    signal: AbortSignal;
    target: StreamLeaseTarget;
  } {
    const session = this.sessions.get(input.token);
    if (!session || session.principalId !== input.principalId) throw new StreamAccessDenied();
    if (
      input.target &&
      (input.target.sourceId !== session.target.sourceId ||
        input.target.grant !== session.target.grant)
    )
      throw new StreamAccessDenied();
    const allowed = this.dependencies.allows(input.principalId, session.target);
    const source = this.dependencies.resolveSource(session.target.sourceId);
    const sameSource = source?.sourceId === session.source.sourceId;
    if (!allowed || !sameSource || this.dependencies.now() >= session.expiresAt) {
      this.revoke(input.token);
      throw new StreamAccessDenied();
    }
    return { signal: session.controller.signal, target: { ...session.target } };
  }

  revoke(token: string): void {
    const session = this.sessions.get(token);
    if (!session) return;
    this.sessions.delete(token);
    session.cancelExpiry();
    session.controller.abort();
    try {
      this.dependencies.onRevoke?.(token);
    } catch {
      // Lease accounting must not fail revocation. The engine close is
      // idempotent, so a missed callback only delays media teardown until
      // the next explicit revoke.
    }
  }

  revokePrincipal(principalId: string): void {
    for (const [token, session] of this.sessions) {
      if (session.principalId === principalId) this.revoke(token);
    }
  }

  revokeSource(sourceId: string): void {
    for (const [token, session] of this.sessions) {
      if (session.target.sourceId === sourceId) this.revoke(token);
    }
  }

  close(): void {
    this.closed = true;
    this.revokeAll();
  }

  revokeAll(): void {
    for (const token of this.sessions.keys()) this.revoke(token);
  }
}
