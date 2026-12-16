import type { AccountUsage } from "@getpaseo/protocol/account-usage";
import type { DisplayTier } from "@/features/account-billing/subscriptions";

/**
 * Free hosts may relay app previews within a metered monthly allowance, while relayed remote
 * desktop stays paid-only (`localOnly`). Local/IPC and direct LAN viewing are never refused.
 *
 * COMPAT(freeMonthlyViewing): hosts released before 2026-11-15 still meter Free viewing
 * against 30 minutes per UTC month and refuse with ambiguous codes. For those hosts (and
 * hosts that report no plan) the rule below keeps the old "used up" detection, which
 * combines the code with facts the client already has:
 *
 *  - preview: `PREVIEW_PAID_REQUIRED` (denial message, or close reason text when the
 *    relay keeps it) also covers a signed-out host, a backend failure and a lapsed
 *    paid lease. A bare 4003 close reaches the client as `PREVIEW_DISCONNECTED`.
 *  - desktop: `STREAM_ACCESS_DENIED` is also the revoked/denied-by-role verdict.
 *
 * A claim of "used up" is only made when it is supported. Remove after the previous
 * release is retired.
 */

/** Optional structured reason a newer host may send; preferred whenever present. */
export const REMOTE_TIME_EXHAUSTED_REASON = "REMOTE_TIME_EXHAUSTED";

export type RemoteViewingSurface = "preview" | "desktop";

export interface RemoteViewingDenialInput {
  surface: RemoteViewingSurface;
  /** Sanitized diagnostic code the failing path already produced. */
  code: string;
  /** The host's verified plan (`server_info.hostTier`); null for older hosts. */
  hostTier: DisplayTier | null;
  /** Structured reason from a newer host, when it sends one. */
  hostReason?: string;
  /**
   * Whether the connection the client used is the relay. Local and direct LAN viewing
   * is never metered, so an ambiguous code there cannot be the allowance.
   */
  viaRelay: boolean;
}

/**
 * - `reported`: the host said the pool is empty.
 * - `probable`: the code is the host's remote-viewing denial and nothing contradicts it.
 * - `check`: the code is ambiguous; only the usage meter can show it was the allowance.
 * - `none`: not an allowance denial. Callers keep their own message.
 */
export type DenialCandidate = "reported" | "probable" | "check" | "none";

/**
 * A Free host refuses relayed remote desktop (`STREAM_ACCESS_DENIED`), while relayed app previews
 * are metered against the Free account's monthly allowance. Hosts that do not report a tier keep
 * their generic message, since the same codes also mean a lapsed lease or a role denial.
 */
export function isFreeOffNetworkDenial(
  input: Pick<RemoteViewingDenialInput, "surface" | "code" | "hostTier" | "viaRelay">,
): boolean {
  if (input.hostTier !== "free" || !input.viaRelay) return false;
  return input.surface === "desktop" && input.code === "STREAM_ACCESS_DENIED";
}

/** @deprecated use `isFreeOffNetworkDenial` with `surface: "desktop"`. */
export function isFreeDesktopOffNetworkDenial(
  input: Pick<RemoteViewingDenialInput, "code" | "hostTier" | "viaRelay">,
): boolean {
  return isFreeOffNetworkDenial({ ...input, surface: "desktop" });
}

export function classifyDenialCandidate(input: RemoteViewingDenialInput): DenialCandidate {
  if (input.hostReason === REMOTE_TIME_EXHAUSTED_REASON) return "reported";
  // The legacy Free pool only meters Free hosts. A paid host refusing is a different problem.
  if (input.hostTier !== null && input.hostTier !== "free") return "none";
  if (input.surface === "preview") {
    if (input.code === "PREVIEW_PAID_REQUIRED") return "probable";
    if (input.code === "PREVIEW_DISCONNECTED") return input.viaRelay ? "check" : "none";
    return "none";
  }
  // COMPAT(freeDesktopOffNetwork): added 2026-11-05. A host that reports no tier may be one
  // that still meters Free desktop sessions, so only that case keeps the allowance check.
  // Remove after the previous release is retired.
  return input.code === "STREAM_ACCESS_DENIED" && input.viaRelay && input.hostTier === null
    ? "check"
    : "none";
}

/**
 * Monthly remote-viewing denials on tier-aware hosts (Free metered app preview, or paid plans'
 * monthly preview/desktop hours). The host sends the same denial codes for several reasons (lapsed
 * lease, signed-out host, revoked device, exhausted hours), so the signed-in owner's own
 * `remoteViewingMonthly` meter must show zero remaining before claiming the hours are used up.
 */
export function isPaidHoursCandidate(
  input: Pick<RemoteViewingDenialInput, "surface" | "code" | "hostTier" | "viaRelay">,
): boolean {
  if (input.hostTier === null || !input.viaRelay) return false;
  if (input.surface === "desktop")
    return input.hostTier !== "free" && input.code === "STREAM_ACCESS_DENIED";
  return input.code === "PREVIEW_PAID_REQUIRED" || input.code === "PREVIEW_DISCONNECTED";
}

/** Whether the phone is signed in with the account that owns the host's allowance. */
export type AccountRelation = "same" | "unknown";

export interface RemoteViewingDenial {
  /**
   * - `localOnly`: the host is on Free, which has no remote viewing off the local network.
   * - `hoursUsed`: a paid plan's monthly remote viewing hours are gone, shown by the owner's own meter.
   * - `exhausted` / `probable`: legacy monthly-pool denials from hosts that predate it.
   */
  kind: "localOnly" | "hoursUsed" | "exhausted" | "probable";
  relation: AccountRelation;
  /** The real diagnostic code, kept for details and logs. */
  code: string;
  /** Start of the next UTC month, only when this account's own meter supplied it. */
  resetAt: string | null;
}

export interface RemoteViewingDenialFacts {
  relation: AccountRelation;
  /** Read the phone account's usage report; only called when the relation is `same`. */
  readUsage(): Promise<AccountUsage>;
}

function exhaustedMeter(usage: AccountUsage): { exhausted: boolean; known: boolean } {
  const meter = usage.remoteViewing;
  if (usage.tier !== "free" || !meter || meter.state !== "available" || meter.remaining === null)
    return { exhausted: false, known: false };
  return { exhausted: meter.remaining <= 0, known: true };
}

/** Nothing is claimed unless the owner's own account reports the plan's hours used up. */
async function resolvePaidHoursDenial(
  base: Pick<RemoteViewingDenial, "relation" | "code">,
  facts: RemoteViewingDenialFacts,
  hostTier: DisplayTier | null,
): Promise<RemoteViewingDenial | null> {
  if (facts.relation !== "same") return null;
  try {
    const usage = await facts.readUsage();
    const tierMatches = hostTier === "free" ? usage.tier === "free" : usage.tier !== "free";
    const meter = tierMatches ? usage.remoteViewingMonthly : undefined;
    if (meter?.state === "available" && meter.remaining !== null && meter.remaining <= 0)
      return { ...base, kind: "hoursUsed", resetAt: meter.resetAt };
  } catch {
    // An unreadable meter proves nothing either way.
  }
  return null;
}

export async function resolveRemoteViewingDenial(
  input: RemoteViewingDenialInput,
  facts: RemoteViewingDenialFacts,
): Promise<RemoteViewingDenial | null> {
  const base = { relation: facts.relation, code: input.code };
  // A host that names the legacy pool is an older host; its own reason stays authoritative.
  if (input.hostReason !== REMOTE_TIME_EXHAUSTED_REASON && isFreeOffNetworkDenial(input))
    return { ...base, kind: "localOnly", resetAt: null };
  if (isPaidHoursCandidate(input) && input.hostReason !== REMOTE_TIME_EXHAUSTED_REASON)
    return resolvePaidHoursDenial(base, facts, input.hostTier);
  const candidate = classifyDenialCandidate(input);
  if (candidate === "none") return null;
  if (candidate === "reported") return { ...base, kind: "exhausted", resetAt: null };
  if (facts.relation === "same") {
    try {
      const usage = await facts.readUsage();
      const { exhausted, known } = exhaustedMeter(usage);
      if (exhausted)
        return { ...base, kind: "exhausted", resetAt: usage.remoteViewing?.resetAt ?? null };
      // The same account still has time, so its allowance is not why this was refused.
      if (known) return null;
    } catch {
      // An unreadable meter proves nothing either way.
    }
  }
  return candidate === "probable" ? { ...base, kind: "probable", resetAt: null } : null;
}
