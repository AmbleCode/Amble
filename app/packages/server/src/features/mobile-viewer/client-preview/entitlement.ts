import { z } from "zod";
import { ACCOUNT_LEASE_MAX_AHEAD_MS } from "../../pairing/account-access/index.js";
import {
  isPaidTier,
  isTierId,
  limitsForTier,
  type TierId,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";

// Only the local main-process account adapter may deliver a server-verified lease.
// This schema is never accepted on the encrypted preview or agent transports.
export const PreviewEntitlementSchema = z
  .object({
    tier: z.enum(["free", "premium", "business", "ai"]),
    expiresAt: z.string().datetime({ offset: true }),
    membershipExpiresAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

/** The account is Free or signed out. A plain withdrawal (`{}`) says neither. */
const PlanFreeSchema = z.strictObject({ plan: z.literal("free") });

/**
 * Structurally matches the managed provider's `ManagedAiLeaseSnapshot`. The
 * managed AI entitlement reads this verified lease, so the value is declared
 * here to keep the preview feature free of a managed-provider import.
 */
export interface VerifiedEntitlementLease {
  tier: string;
  expiresAt: number | null;
  membershipExpiresAt: number | null;
}

export class PreviewEntitlement {
  private until = 0;
  private verifiedTier: string | null = null;
  private membershipUntil = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private leaseListener: ((saidFree: boolean) => void) | undefined;
  constructor(
    private readonly revoke: () => void,
    private readonly now = Date.now,
    /** Fired only when paid access or tier changes, never on a same-state renewal. */
    private readonly onChange?: () => void,
  ) {}

  allows(): boolean {
    return this.now() < this.until;
  }

  /** The verified tier, or Free when no paid lease is active. Fail closed. */
  tier(): TierId {
    return this.allows() && isTierId(this.verifiedTier) ? this.verifiedTier : "free";
  }

  /** The authoritative limits for the current tier. Never client-supplied. */
  limits(): TierLimits {
    return limitsForTier(this.tier());
  }

  /**
   * The currently verified lease, or null when no paid lease is active. Managed
   * AI uses this as its only entitlement authority and fails closed on null.
   */
  currentLease(): VerifiedEntitlementLease | null {
    if (!this.allows()) return null;
    return {
      tier: this.verifiedTier ?? "free",
      expiresAt: this.until,
      membershipExpiresAt: this.membershipUntil > 0 ? this.membershipUntil : null,
    };
  }

  /** Hears every update, including one that leaves the host on Free. */
  onLeaseUpdate(listener: (saidFree: boolean) => void): void {
    this.leaseListener = listener;
  }

  update(input: unknown): void {
    this.apply(input);
    this.leaseListener?.(PlanFreeSchema.safeParse(input).success);
  }

  private apply(input: unknown): void {
    const wasAllowed = this.allows();
    const previousTier = this.verifiedTier;
    // Rejected updates revoke the old lease; they cannot preserve paid access.
    let until = 0;
    let tier: string | null = null;
    let membershipUntil = 0;
    const parsed = PreviewEntitlementSchema.safeParse(input);
    if (parsed.success) {
      const lease = Date.parse(parsed.data.expiresAt);
      const membership =
        parsed.data.membershipExpiresAt === null ? 0 : Date.parse(parsed.data.membershipExpiresAt);
      // ADR 0142: the service issues ten-minute leases (90 seconds from a previous service).
      // The bound must match the desktop adapter's, or every current lease reads as Free.
      if (
        isPaidTier(parsed.data.tier) &&
        lease > this.now() &&
        lease <= this.now() + ACCOUNT_LEASE_MAX_AHEAD_MS
      ) {
        until = Math.min(lease, membership);
        tier = parsed.data.tier;
        membershipUntil = membership;
      }
    }
    clearTimeout(this.timer);
    this.until = until;
    this.verifiedTier = tier;
    this.membershipUntil = membershipUntil;
    if (!this.allows()) {
      this.revoke();
      if (wasAllowed) this.onChange?.();
      return;
    }
    this.timer = setTimeout(() => {
      this.until = 0;
      this.revoke();
      this.onChange?.();
    }, until - this.now());
    this.timer.unref();
    if (wasAllowed !== this.allows() || previousTier !== this.verifiedTier) this.onChange?.();
  }

  close(): void {
    clearTimeout(this.timer);
    this.until = 0;
    this.verifiedTier = null;
    this.membershipUntil = 0;
    this.revoke();
  }
}
