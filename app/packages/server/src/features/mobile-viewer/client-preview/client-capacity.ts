import {
  clientLimitError,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";

/**
 * Host-owned accounting, not authentication or a source of paid entitlement.
 * The limit comes from the verified tier's authoritative table; the caller must
 * supply the server-verified lease's limits, never a client-supplied plan.
 *
 * Only relay/remote live preview counts against `previewClients`. Local IPC and
 * direct LAN preview are a separate transport: they must keep working when the
 * remote cap is zero, so `reserve(..., false)` is a no-op.
 */
export class PreviewClientCapacity {
  private readonly clients = new Map<string, Set<symbol>>();

  constructor(private readonly limits: () => TierLimits) {}

  get activeClients(): number {
    return this.clients.size;
  }

  /** The concurrent remote-client cap for the current tier. */
  get limit(): number {
    return this.limits().previewClients;
  }

  /**
   * Reserve a concurrent remote preview client. Pass `remote: false` for local
   * IPC/LAN preview; those are not relay clients and are not counted. Identity
   * must be canonical and authenticated by the caller, never app-supplied.
   */
  reserve(clientIdentity: string, remote = true): () => void {
    if (!remote) return () => {};
    const tier = this.limits();
    const limit = tier.previewClients;
    if (!clientIdentity || !Number.isInteger(limit) || limit < 0)
      throw clientLimitError(tier.id, limit);
    let reservations = this.clients.get(clientIdentity);
    if (!reservations) {
      if (this.clients.size >= limit) throw clientLimitError(tier.id, limit);
      reservations = new Set();
      this.clients.set(clientIdentity, reservations);
    }
    const reservation = Symbol();
    reservations.add(reservation);
    const owned = reservations;
    return () => {
      if (!owned.delete(reservation)) return;
      if (owned.size === 0 && this.clients.get(clientIdentity) === owned)
        this.clients.delete(clientIdentity);
    };
  }
}
