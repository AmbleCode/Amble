// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { randomUUID } from "node:crypto";

// Pending bearer capabilities, not active downloads. Keep issued tokens valid;
// reject additional issuance until consumption, expiry or revocation frees space.
// This permits large batches while bounding both retained state and expiry scans.
export const MAX_PENDING_DOWNLOAD_TOKENS = 1024;

export interface DownloadTokenEntry {
  token: string;
  path: string;
  absolutePath: string;
  fileName: string;
  mimeType: string;
  size: number;
  /** Scoped gateway identity for connection-based downloads. HTTP remains compatible. */
  root?: string;
  revision?: string;
  expiresAt: number;
  /**
   * The paired device that requested this capability, when the issuer is one that
   * can be revoked. Local Owner issuance is validated through local admission;
   * tokens minted without an issuer by trusted internal callers retain the bearer model.
   *
   * A token that names an issuer is not authority by itself. It is only redeemable
   * while `DownloadTokenStore.setIssuerAuthority` reports that issuer still holds
   * the grant, so revoking a device ends its outstanding capabilities immediately
   * rather than after their TTL.
   */
  issuerPrincipalId?: string;
}

/**
 * Reports whether an issuing principal still holds the authority that produced its
 * tokens. Returns false for a revoked, unknown or no-longer-authorized principal.
 * It is consulted at consumption and again by the caller around any open it starts.
 */
export type DownloadTokenIssuerAuthority = (issuerPrincipalId: string) => boolean;

interface DownloadTokenStoreOptions {
  ttlMs: number;
  now?: () => number;
}

export class DownloadTokenStore {
  private readonly ttlMs: number;
  private readonly now: () => number;
  private readonly tokens = new Map<string, DownloadTokenEntry>();
  /** Issuer -> its live tokens, so revocation never scans unrelated entries. */
  private readonly byIssuer = new Map<string, Set<string>>();
  /** In-flight reads to stop when their issuer is revoked. */
  private readonly activeStreams = new Map<string, Set<() => void>>();
  private issuerAuthority: DownloadTokenIssuerAuthority | null = null;

  constructor(options: DownloadTokenStoreOptions) {
    this.ttlMs = options.ttlMs;
    this.now = options.now ?? (() => Date.now());
  }

  /**
   * The live authority every issuer-bound token is checked against.
   *
   * Injecting it here is deliberate: the store holds no pairing, registry or
   * session knowledge, so it cannot decide authority for itself. While no
   * authority is installed, an issuer-bound token is denied rather than trusted.
   */
  setIssuerAuthority(authority: DownloadTokenIssuerAuthority | null): void {
    this.issuerAuthority = authority;
  }

  /** Whether a named issuer still holds the grant its tokens were issued under. */
  issuerIsAuthorized(issuerPrincipalId: string | undefined): boolean {
    if (!issuerPrincipalId) return true;
    try {
      return this.issuerAuthority?.(issuerPrincipalId) === true;
    } catch {
      // Authority that cannot answer is not authority.
      return false;
    }
  }

  issueToken(input: Omit<DownloadTokenEntry, "token" | "expiresAt">): DownloadTokenEntry {
    this.pruneExpired();
    if (this.tokens.size >= MAX_PENDING_DOWNLOAD_TOKENS)
      throw new Error("Too many pending downloads");
    const token = randomUUID();
    const expiresAt = this.now() + this.ttlMs;
    const entry: DownloadTokenEntry = {
      ...input,
      token,
      expiresAt,
    };
    this.tokens.set(token, entry);
    if (entry.issuerPrincipalId) {
      let live = this.byIssuer.get(entry.issuerPrincipalId);
      if (!live) {
        live = new Set();
        this.byIssuer.set(entry.issuerPrincipalId, live);
      }
      live.add(token);
    }
    return entry;
  }

  /**
   * Single use, and deletion happens before any expiry or authority decision: a
   * denied token is spent exactly like an expired one, so a caller cannot retry a
   * capability it has already presented.
   */
  consumeToken(token: string): DownloadTokenEntry | null {
    const entry = this.tokens.get(token);
    if (!entry) {
      return null;
    }

    this.forget(token, entry);

    if (entry.expiresAt <= this.now()) {
      return null;
    }

    if (!this.issuerIsAuthorized(entry.issuerPrincipalId)) {
      return null;
    }

    return entry;
  }

  /**
   * Drop every outstanding capability of one principal and stop its in-flight
   * reads. Returns how many tokens were withdrawn.
   */
  revokeForPrincipal(principalId: string): number {
    const live = this.byIssuer.get(principalId);
    this.byIssuer.delete(principalId);
    let withdrawn = 0;
    for (const token of live ?? []) {
      const entry = this.tokens.get(token);
      if (!entry) continue;
      this.tokens.delete(token);
      withdrawn += 1;
    }
    const streams = this.activeStreams.get(principalId);
    this.activeStreams.delete(principalId);
    for (const stop of streams ?? []) {
      try {
        stop();
      } catch {
        // A stream that cannot be stopped is destroyed by its own close path.
      }
    }
    return withdrawn;
  }

  /**
   * Register an in-flight read for an issuer so revocation can stop it. Returns the
   * deregistration, which the caller must run on every exit path so a finished
   * stream never leaves bound state behind.
   */
  observeStream(issuerPrincipalId: string | undefined, stop: () => void): () => void {
    if (!issuerPrincipalId) return () => {};
    let streams = this.activeStreams.get(issuerPrincipalId);
    if (!streams) {
      streams = new Set();
      this.activeStreams.set(issuerPrincipalId, streams);
    }
    streams.add(stop);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (!streams) return;
      streams.delete(stop);
      // Identity-checked, because this set outlives the map entry: after a
      // revocation deletes the entry, a later registration installs a new set, and
      // a release captured here would otherwise delete the new registration and
      // leave that stream unreachable by the next revocation.
      if (streams.size === 0 && this.activeStreams.get(issuerPrincipalId) === streams) {
        this.activeStreams.delete(issuerPrincipalId);
      }
    };
  }

  private forget(token: string, entry: DownloadTokenEntry): void {
    this.tokens.delete(token);
    if (!entry.issuerPrincipalId) return;
    const live = this.byIssuer.get(entry.issuerPrincipalId);
    live?.delete(token);
    if (live && live.size === 0) this.byIssuer.delete(entry.issuerPrincipalId);
  }

  private pruneExpired(): void {
    const now = this.now();
    for (const [token, entry] of this.tokens) {
      if (entry.expiresAt <= now) {
        this.forget(token, entry);
      }
    }
  }
}
