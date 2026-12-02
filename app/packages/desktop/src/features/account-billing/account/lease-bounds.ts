/**
 * Account lease bounds (ADR 0142). The service now issues ten-minute leases; a previous
 * service still issues 90 seconds. These are maxima a client accepts, and renewal follows
 * the server-declared expiry, so both lengths work and there is one compatibility path.
 */
export const ACCOUNT_LEASE_MS = 600_000;
/** Clock-skew and delivery headroom on top of a lease, matching the service and relay. */
export const LEASE_CLOCK_LEAD_MS = 120_000;
/** The furthest ahead a paid plan lease may be dated. */
export const PLAN_LEASE_MAX_MS = ACCOUNT_LEASE_MS + LEASE_CLOCK_LEAD_MS;
