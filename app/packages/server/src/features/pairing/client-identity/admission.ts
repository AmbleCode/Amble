import { resolveLiveClientIdentity } from "./live-identity.js";
import type { Family, PairingState } from "./schema.js";

/**
 * Host-owned concurrent-client accounting keyed by proven installation identity.
 *
 * The limit is supplied by the caller from the server-verified tier; this class
 * never reads a client-supplied plan. Keying by the canonical identity means a
 * reconnect or a second session for one installation reuses its slot, while a
 * distinct installation consumes a new one. It grants no permission: the
 * credential owner still authorizes every request, and the key only
 * deduplicates accounting (see `live-identity.ts`).
 */
export class ClientAdmission {
  private readonly reservations = new Map<string, Set<symbol>>();

  constructor(
    private readonly state: () => PairingState,
    private readonly limit: () => number,
    /** Refusal for a reached cap; the caller keeps its tier-specific wire code. */
    private readonly onLimit: () => Error,
  ) {}

  /** Distinct installation identities currently holding a slot. */
  get active(): number {
    return this.reservations.size;
  }

  /**
   * Reserve one active slot for a live grant. The `family`/`grantId` must come
   * from the authenticated credential, never from a request field or a client
   * hint. The returned release is idempotent and never frees another identity.
   */
  reserve(family: Family, grantId: string): () => void {
    const identity = resolveLiveClientIdentity(this.state(), family, grantId);
    const limit = this.limit();
    if (!Number.isInteger(limit) || limit < 0) throw this.onLimit();
    let owned = this.reservations.get(identity);
    if (!owned) {
      if (this.reservations.size >= limit) throw this.onLimit();
      owned = new Set();
      this.reservations.set(identity, owned);
    }
    const reservation = Symbol();
    owned.add(reservation);
    const group = owned;
    return () => {
      if (!group.delete(reservation)) return;
      if (group.size === 0 && this.reservations.get(identity) === group)
        this.reservations.delete(identity);
    };
  }
}
