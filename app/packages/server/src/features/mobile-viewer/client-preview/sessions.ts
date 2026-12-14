import { randomBytes } from "node:crypto";
import { previewReportContext } from "./report-context.js";

export interface PreviewTarget {
  workspaceId: string;
  scriptName: string;
}

export interface PreviewRuntime {
  port: number;
  /** Identity of this service process, not merely its reusable TCP port. */
  runtimeId: string;
}

interface Dependencies {
  allows(principalId: string, target: PreviewTarget): boolean;
  /**
   * Runtime lookup for a viewer. Principal-scoped so a project that runs a
   * per-client instance resolves to that viewer's own process rather than the
   * shared service. Shared targets ignore the principal.
   */
  resolve(principalId: string, target: PreviewTarget): PreviewRuntime | null;
  now(): number;
  schedule(expire: () => void, delayMs: number): () => void;
  /** Optional host-owned reservation adapter; caller resolves canonical client identity. */
  reserveClient?(principalId: string, target: PreviewTarget): () => void;
  /**
   * Optional cleanup hook fired whenever a lease ends (expiry, revocation,
   * shutdown). `remaining` is how many leases for the same principal and target
   * are still live, so the composition root only stops a per-client instance when
   * the last viewer for it goes away. Shared targets are ignored.
   */
  onRevoke?(principalId: string, target: PreviewTarget, remaining: number): void;
  onChanged?(target: PreviewTarget, runtimeId: string): boolean | void;
  /** Diagnostics only: why a lease ended. Carries no token or principal. */
  onEnded?(ended: PreviewLeaseEnd): void;
}

export interface PreviewLeaseEnd {
  reason:
    | "lease_expired"
    | "released_or_revoked"
    | "access_removed"
    | "app_restarted"
    | "viewing_time_used_up";
  route: "local" | "relay" | "unknown";
  target: PreviewTarget;
  ageMs: number;
  /** How long the viewer had been silent when the lease ended. */
  silentMs: number;
}

const LEASE_MS = 300_000;
/**
 * How long the Owner's own computer on a direct route may stay silent. Each request is its
 * own connection, so silence is the only sign that a viewer was abandoned.
 */
const DIRECT_OWNER_LEASE_MS = 30 * 60_000;

/** The long window needs a current yes from the host's Owner check. */
function leaseTerms(directOwner?: () => boolean) {
  return directOwner?.() === true
    ? { duration: DIRECT_OWNER_LEASE_MS, directOwner }
    : { duration: LEASE_MS };
}

interface Session {
  /** Independent public label, with no admission authority. */
  reportReference: string;
  principalId: string;
  inactivityRoute: "local" | "relay" | "unknown";
  target: PreviewTarget;
  runtime: PreviewRuntime;
  expiresAt: number;
  issuedAt: number;
  lastContactAt: number;
  controller: AbortController;
  cancelExpiry(): void;
  releaseClient(): void;
  viewingAllowed?(): boolean;
  /** Present only while this lease has the longer direct Owner window. */
  directOwner?(): boolean;
}

function lostAccessReason(allowed: boolean, sameRuntime: boolean): PreviewLeaseEnd["reason"] {
  if (!allowed) return "access_removed";
  return sameRuntime ? "lease_expired" : "app_restarted";
}

export class PreviewAccessDenied extends Error {
  constructor() {
    super("Preview access is unavailable");
    this.name = "PreviewAccessDenied";
  }
}
export class PreviewSourceChanged extends Error {
  constructor() {
    super("PREVIEW_SOURCE_CHANGED");
  }
}

/** Private preview leases. The composition root supplies authenticated authority and runtime lookup. */
export class PreviewSessions {
  private readonly sessions = new Map<string, Session>();
  private readonly changed = new Map<
    string,
    { principalId: string; expiresAt: number; timeExpired?: boolean }
  >();
  private closed = false;

  constructor(private readonly dependencies: Dependencies) {}

  /** Outstanding admitted leases protect active preview work from idle shutdown. */
  activeCount(): number {
    return this.sessions.size;
  }

  issue(input: {
    principalId: string;
    target: PreviewTarget;
    inactivityRoute?: "local" | "relay" | "unknown";
    /**
     * Supplied by the host only for a route it observed to be direct. Answers whether the
     * device is still the Owner's; anything else keeps the ordinary lease.
     */
    directOwner?: () => boolean;
  }): {
    token: string;
    expiresAt: number;
  } {
    for (const [token, session] of this.sessions)
      if (this.dependencies.now() >= session.expiresAt) this.expire(token);
    if (this.closed || this.sessions.size >= 256) throw new PreviewAccessDenied();
    const target = Object.freeze({ ...input.target });
    if (!this.dependencies.allows(input.principalId, target)) throw new PreviewAccessDenied();
    const runtime = this.dependencies.resolve(input.principalId, target);
    if (!runtime || !Number.isInteger(runtime.port) || runtime.port < 1 || runtime.port > 65535) {
      throw new PreviewAccessDenied();
    }
    const token = randomBytes(32).toString("base64url");
    const { duration, ...direct } = leaseTerms(input.directOwner);
    const expiresAt = this.dependencies.now() + duration;
    const releaseClient =
      this.dependencies.reserveClient?.(input.principalId, target) ?? (() => {});
    let cancelExpiry: () => void;
    try {
      cancelExpiry = this.dependencies.schedule(() => {
        if (this.sessions.get(token)?.expiresAt === expiresAt) this.expire(token);
      }, duration);
    } catch (error) {
      releaseClient();
      throw error;
    }
    this.sessions.set(token, {
      reportReference: randomBytes(16).toString("hex"),
      principalId: input.principalId,
      inactivityRoute: input.inactivityRoute ?? "unknown",
      target,
      runtime: Object.freeze({ ...runtime }),
      expiresAt,
      issuedAt: this.dependencies.now(),
      lastContactAt: this.dependencies.now(),
      controller: new AbortController(),
      cancelExpiry,
      releaseClient,
      ...direct,
    });
    try {
      if (this.dependencies.onChanged?.(target, runtime.runtimeId) === false)
        throw new PreviewAccessDenied();
    } catch {
      this.revoke(token);
      throw new PreviewAccessDenied();
    }
    return { token, expiresAt };
  }

  resolve(input: { principalId: string; token: string; target?: PreviewTarget }): {
    port: number;
    signal: AbortSignal;
  } {
    const session = this.sessions.get(input.token);
    const changed = this.changed.get(input.token);
    if (
      !session &&
      changed?.principalId === input.principalId &&
      changed.expiresAt > this.dependencies.now()
    ) {
      if (changed.timeExpired) throw new Error("PREVIEW_PAID_REQUIRED");
      throw new PreviewSourceChanged();
    }
    if (!session || session.principalId !== input.principalId) throw new PreviewAccessDenied();
    if (
      input.target &&
      (input.target.workspaceId !== session.target.workspaceId ||
        input.target.scriptName !== session.target.scriptName)
    )
      throw new PreviewAccessDenied();
    const allowed = this.dependencies.allows(input.principalId, session.target);
    const runtime = this.dependencies.resolve(input.principalId, session.target);
    const sameRuntime =
      runtime?.runtimeId === session.runtime.runtimeId && runtime?.port === session.runtime.port;
    if (!allowed || !sameRuntime || this.dependencies.now() >= session.expiresAt) {
      this.revoke(input.token, false, lostAccessReason(allowed, sameRuntime));
      throw new PreviewAccessDenied();
    }
    if (session.viewingAllowed?.() === false) {
      this.revoke(input.token, true);
      throw new Error("PREVIEW_PAID_REQUIRED");
    }
    session.lastContactAt = this.dependencies.now();
    return { port: session.runtime.port, signal: session.controller.signal };
  }

  /** Existing viewers poll status each second. Lost viewers cannot renew time forever. */
  viewingActive(token: string): boolean {
    const session = this.sessions.get(token);
    return (
      !!session &&
      !session.controller.signal.aborted &&
      this.dependencies.now() - session.lastContactAt < 15_000
    );
  }

  /** Bind a host-owned budget guard to the already authorized lease. */
  restrict(token: string, allowed: () => boolean): void {
    const session = this.sessions.get(token);
    if (!session || !allowed()) throw new PreviewAccessDenied();
    session.viewingAllowed = allowed;
  }

  /** A live authenticated status owner may renew; expired/replaced authority cannot. */
  renew(input: { principalId: string; token: string; target: PreviewTarget }): number {
    this.resolve(input);
    const session = this.sessions.get(input.token)!;
    // A device that is no longer the Owner's drops to the ordinary window at once.
    const downgraded = session.directOwner !== undefined && !session.directOwner();
    if (downgraded) delete session.directOwner;
    const duration = session.directOwner ? DIRECT_OWNER_LEASE_MS : LEASE_MS;
    // Renew once 150 seconds of the window have passed.
    if (!downgraded && session.expiresAt - this.dependencies.now() > duration - 150000)
      return session.expiresAt;
    const expiresAt = this.dependencies.now() + duration;
    const cancelExpiry = this.dependencies.schedule(() => {
      if (this.sessions.get(input.token)?.expiresAt === expiresAt) this.expire(input.token);
    }, duration);
    session.cancelExpiry();
    session.cancelExpiry = cancelExpiry;
    session.expiresAt = expiresAt;
    return expiresAt;
  }

  /** Safe public facts only after checking the exact current authorized lease. */
  reportContext(input: { principalId: string; token: string; target: PreviewTarget }) {
    // Reuse the same principal, target, expiry and live-runtime checks as frames.
    this.resolve(input);
    return previewReportContext(
      this.sessions.get(input.token)!.reportReference,
      this.dependencies.now(),
    );
  }

  /** Classify only current, authorized leases for the exact running process. */
  inactivityRoute(target: PreviewTarget, runtimeId: string): "local" | "relay" | "unknown" {
    let relay = false;
    for (const session of this.sessions.values()) {
      if (
        session.target.workspaceId !== target.workspaceId ||
        session.target.scriptName !== target.scriptName ||
        session.runtime.runtimeId !== runtimeId ||
        session.controller.signal.aborted ||
        this.dependencies.now() >= session.expiresAt ||
        !this.dependencies.allows(session.principalId, session.target)
      )
        continue;
      const runtime = this.dependencies.resolve(session.principalId, session.target);
      if (runtime?.runtimeId !== runtimeId || runtime.port !== session.runtime.port) continue;
      if (session.inactivityRoute === "local") return "local";
      relay ||= session.inactivityRoute === "relay";
    }
    return relay ? "relay" : "unknown";
  }

  private expire(token: string): void {
    this.revoke(token, false, "lease_expired");
  }

  revoke(
    token: string,
    timeExpired = false,
    reason: PreviewLeaseEnd["reason"] = timeExpired
      ? "viewing_time_used_up"
      : "released_or_revoked",
  ): void {
    const session = this.sessions.get(token);
    if (!session) return;
    try {
      this.dependencies.onEnded?.({
        reason,
        route: session.inactivityRoute,
        target: session.target,
        ageMs: this.dependencies.now() - session.issuedAt,
        silentMs: this.dependencies.now() - session.lastContactAt,
      });
    } catch {
      // Diagnostics must never block revocation.
    }
    if (timeExpired) {
      for (const [key, entry] of this.changed)
        if (entry.expiresAt <= this.dependencies.now()) this.changed.delete(key);
      if (this.changed.size >= 256) this.changed.delete(this.changed.keys().next().value!);
      this.changed.set(token, {
        principalId: session.principalId,
        expiresAt: session.expiresAt,
        timeExpired: true,
      });
    }
    this.sessions.delete(token);
    session.cancelExpiry();
    session.controller.abort();
    try {
      this.dependencies.onChanged?.(session.target, session.runtime.runtimeId);
    } catch {
      /* revocation continues */
    }
    try {
      session.releaseClient();
    } catch {
      // Accounting failure must not leave authorized streams alive or stop bulk revocation.
      // The adapter may retain capacity, which fails closed for future admissions.
    }
    try {
      let remaining = 0;
      for (const other of this.sessions.values()) {
        if (
          other.principalId === session.principalId &&
          other.target.workspaceId === session.target.workspaceId &&
          other.target.scriptName === session.target.scriptName
        ) {
          remaining += 1;
        }
      }
      this.dependencies.onRevoke?.(session.principalId, session.target, remaining);
    } catch {
      // A cleanup hook must never block revoking the remaining leases.
    }
  }

  revokePrincipal(principalId: string, sourceChanged = false): void {
    for (const [token, entry] of this.changed)
      if (entry.expiresAt <= this.dependencies.now()) this.changed.delete(token);
    for (const [token, session] of this.sessions) {
      if (session.principalId !== principalId) continue;
      if (sourceChanged) {
        if (this.changed.size >= 256) this.changed.delete(this.changed.keys().next().value!);
        this.changed.set(token, { principalId, expiresAt: session.expiresAt });
      }
      this.revoke(token);
    }
  }

  revokeTarget(target: PreviewTarget): void {
    for (const [token, session] of this.sessions) {
      const matches =
        session.target.workspaceId === target.workspaceId &&
        session.target.scriptName === target.scriptName;
      if (matches) this.revoke(token);
    }
  }

  close(): void {
    this.closed = true;
    this.revokeAll();
    this.changed.clear();
  }

  revokeAll(): void {
    for (const token of this.sessions.keys()) this.revoke(token);
  }

  revokeWhere(matches: (principalId: string) => boolean): void {
    for (const [token, session] of this.sessions)
      if (matches(session.principalId)) this.revoke(token);
  }

  /** End matching long-window leases now. Ordinary leases keep their own checks. */
  revokeDirectOwners(matches: (principalId: string) => boolean): void {
    for (const [token, session] of this.sessions)
      if (session.directOwner && matches(session.principalId)) this.revoke(token);
  }

  /** A long window must not outlive its app: recheck those leases when its runtime changes. */
  revalidateDirectOwners(target: PreviewTarget): void {
    for (const [token, session] of this.sessions) {
      if (
        !session.directOwner ||
        session.target.workspaceId !== target.workspaceId ||
        session.target.scriptName !== target.scriptName
      )
        continue;
      let current = false;
      try {
        const runtime = this.dependencies.resolve(session.principalId, session.target);
        current =
          runtime?.runtimeId === session.runtime.runtimeId && runtime.port === session.runtime.port;
      } catch {
        // An unreadable runtime ends the lease.
      }
      if (!current) this.revoke(token);
    }
  }
}
