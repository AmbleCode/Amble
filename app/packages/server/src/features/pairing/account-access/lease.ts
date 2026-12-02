/**
 * Proof and directory lease length the daemon accepts (ADR 0142). The service issues ten
 * minutes; a previous service issues 90 seconds. These are maxima, never a target.
 */
export const ACCOUNT_ACCESS_LEASE_MS = 600_000;
/** The furthest ahead an account lease may be dated, including clock-skew headroom. */
export const ACCOUNT_LEASE_MAX_AHEAD_MS = ACCOUNT_ACCESS_LEASE_MS + 120_000;
