import facts from "./plan-facts.json";

/*
 * Lineup of 2026-11-17 (owner numbers, docs/plan/amble-pricing-market-20261117.md): Free, Premium
 * ($15/month, $165/year), Pro (from $50/month, $500/year, includes Amble Cloud: 100 running
 * hours + 10 GiB), Business and Enterprise. The app sells Premium and Pro only: Business and
 * Enterprise are advertised on the website and bought through support (owner, 2026-11-29), so
 * here they only name and rank a held plan. Every number the app quotes lives in
 * `plan-facts.json`; this file only derives copy from it. Premium launches at 50 GB relay /
 * 10 GB hosted video fallback / 15 min voice and is planned to rise to 100 GB / 20 GB / 30 min:
 * that is an edit to the Premium limits in `plan-facts.json` (and the same edit in the server
 * table), nothing else.
 * Premium/Pro prices shown on cards still come from the billing status when it is available.
 */

/**
 * The two tiers the app sells, in upgrade order. `premium` is the public "Amble Premium"
 * tier (formerly "Amble Pro") and `ai` is the public "Amble Pro" tier (formerly "Amble AI").
 * The wire ids are unchanged so older hosts keep working: internal ids match `TIER_LIMITS` in
 * `packages/server/src/features/account-billing/entitlements/tier-limits.ts`. COMPAT(tierIds): `pro` is read as
 * `ai` (see `normalizeTierId`).
 */
export type PaidTierId = "premium" | "ai";

/** Amble Cloud ships with Pro and above; the figures come from one place. */
export const CLOUD_INCLUDED_HOURS: number = facts.cloud.includedHours;
export const CLOUD_INCLUDED_GIB: number = facts.cloud.includedGib;

/** Plan prices in cents, from `plan-facts.json`. Annual prices are not sold in the app yet. */
export const PLAN_PRICES = facts.prices;

/**
 * A recorded copy of the fields the upgrade copy quotes. The daemon cannot be
 * imported from the app bundle, so `tier-limits.test.ts` asserts this stays
 * equal to `TIER_LIMITS`. Numbers are never written by hand in the UI: the
 * feature lines are generated from these.
 */
export interface PlanLimits {
  /** Pooled concurrent client identities per host; the accepted D01 cap. */
  readonly activeClients: number;
  /** @deprecated split field retained for the deployed payload; quote `activeClients`. */
  readonly localClients: number | null;
  /** @deprecated split field retained for the deployed payload; quote `activeClients`. */
  readonly previewClients: number;
  readonly pairedDevices: number;
  /** Retired hosted-model flag. Recorded so the drift check against the server table stays exact; never quoted. */
  readonly ambleAi?: boolean;
  /** Owner-created virtual screens; recorded for drift checks, not quoted in plan copy. */
  readonly virtualDisplays: boolean;
  readonly relayMessaging: boolean;
  readonly relayLivePreview: boolean;
  /** Managed relay traffic included per account per UTC month, in bytes. */
  readonly relayMonthlyBytes: number;
  /** Monthly Cloudflare request units included per account (sockets + messages at 20:1). */
  readonly relayMonthlyRequests: number;
  /** Shared remote viewing seconds per account per UTC month; null for paid plans. */
  readonly remoteMonthlySeconds: number | null;
  readonly voiceDailySeconds: number | null;
  readonly voiceMaxAudioSeconds: number;
  readonly teamFeatures: boolean;
  /** Third-party Connections add-ons; Premium and above. */
  readonly connections: boolean;
}

export interface PlanFact {
  readonly tier: PaidTierId;
  readonly name: string;
  /** Display copy for the account TURN policy, checked against the relay gateway. */
  readonly estimatedTurnMonthlyBytes: number;
  readonly limits: PlanLimits;
}

/**
 * One quoted line about a plan: a `planCard.*` translation key, the figures it takes and
 * whether the tier includes it.
 */
export interface PlanFeature {
  readonly key: string;
  readonly values?: Readonly<Record<string, number>>;
  readonly included: boolean;
}

/**
 * A monthly price for display. Billing is USD and monthly-only in V1 (the
 * billing function rejects any other interval), so the currency is fixed here
 * and `formatMonthlyPrice` renders the symbol.
 */
export interface PlanPrice {
  readonly cents: number;
  readonly interval: "month" | "year";
}

export interface UpgradePlan {
  readonly tier: PaidTierId;
  readonly name: string;
  /** The few lines on the card: only what this tier adds over the one below it. */
  readonly highlights: readonly PlanFeature[];
  /** Every limit of the tier, shown on demand. */
  readonly features: readonly PlanFeature[];
  /** The paid tier directly below this one, or null for the lowest tier. */
  readonly lowerTierName: string | null;
  readonly recommended: boolean;
  /** True when the quoted price is a floor ("from $50"), not a flat price. */
  readonly priceStartsAt: boolean;
}

export const PLAN_FACTS: readonly PlanFact[] = facts.plans.filter(
  (plan): plan is typeof plan & { tier: PaidTierId } =>
    plan.tier === "premium" || plan.tier === "ai",
);

/**
 * The owner's recommended tier: Amble Premium is the everyday paid plan, so it
 * carries the RECOMMENDED badge. Amble Pro stays the highest self-serve tier (it adds
 * Amble Cloud), but the recommendation is a separate, deliberate choice.
 */
export const RECOMMENDED_TIER: PaidTierId = "premium";

/** Whole hours of relayed remote viewing in a monthly cap given in seconds (the server table's unit). */
function remoteViewingHours(monthlySeconds: number): number {
  return Math.floor(monthlySeconds / 3600);
}

interface CloudAllowance {
  readonly hours: number;
  readonly gib: number;
}

/**
 * Every implemented limit of one tier. Each number comes from plan metadata; figures in
 * `plan-facts.json` are checked against the server entitlements and account TURN gateway
 * policy. A line is marked `included: false` when the tier does not carry it, so the list
 * can show a distinct glyph instead of a check.
 */
export function planFeatures(
  limits: PlanLimits,
  estimatedTurnMonthlyBytes = 0,
  cloud: CloudAllowance | null = null,
): PlanFeature[] {
  return [
    feature("limit.devices", { devices: limits.activeClients }),
    limits.relayMessaging
      ? feature("limit.messaging")
      : feature("limit.messagingNone", undefined, false),
    ...(limits.relayLivePreview
      ? [
          feature("limit.previews"),
          // COMPAT(unmeteredPaidViewing): a host or plan table from before 2026-11-18 reports no
          // cap (null) for paid plans. Remove after the previous release is retired.
          limits.remoteMonthlySeconds === null
            ? feature("limit.viewingUnlimited")
            : feature("limit.viewing", { hours: remoteViewingHours(limits.remoteMonthlySeconds) }),
          feature("limit.relayData", { gb: limits.relayMonthlyBytes / 1_000_000_000 }),
        ]
      : [feature("limit.viewingNone", undefined, false)]),
    estimatedTurnMonthlyBytes > 0
      ? feature("limit.video", { gb: estimatedTurnMonthlyBytes / 1_000_000_000 })
      : feature("limit.videoNone", undefined, false),
    feature("limit.pairings", { devices: limits.pairedDevices }),
    voiceFeature(limits.voiceDailySeconds),
    ...(cloud ? [feature("limit.cloud", { hours: cloud.hours, gib: cloud.gib })] : []),
    feature("limit.connections", undefined, limits.connections),
  ];
}

function voiceFeature(seconds: number | null): PlanFeature {
  if (seconds === null) return feature("limit.voiceUnlimited");
  if (seconds === 0) return feature("limit.voiceNone", undefined, false);
  return feature("limit.voice", { minutes: Math.round(seconds / 60) });
}

/**
 * The card's short list, in order of what a buyer cares about. A line the tier below already
 * gives, unchanged, is left out: the card says "Everything in …" instead.
 */
export function planHighlights(
  limits: PlanLimits,
  cloud: CloudAllowance | null = null,
  lower: PlanLimits | null = null,
): PlanFeature[] {
  const lines: PlanFeature[] = [];
  if (cloud) lines.push(feature("short.cloud", { hours: cloud.hours, gib: cloud.gib }));
  const viewingChanged =
    !lower?.relayLivePreview || lower.remoteMonthlySeconds !== limits.remoteMonthlySeconds;
  if (limits.relayLivePreview && viewingChanged) {
    lines.push(
      limits.remoteMonthlySeconds === null
        ? feature("short.viewingUnlimited")
        : feature("short.viewing", { hours: remoteViewingHours(limits.remoteMonthlySeconds) }),
    );
  }
  if (lower?.activeClients !== limits.activeClients)
    lines.push(feature("short.devices", { devices: limits.activeClients }));
  if (limits.connections && !lower?.connections) lines.push(feature("short.connections"));
  if (limits.voiceDailySeconds !== 0 && lower?.voiceDailySeconds !== limits.voiceDailySeconds) {
    lines.push(
      limits.voiceDailySeconds === null
        ? feature("short.voiceUnlimited")
        : feature("short.voice", { minutes: Math.round(limits.voiceDailySeconds / 60) }),
    );
  }
  return lines;
}

function feature(key: string, values?: PlanFeature["values"], included = true): PlanFeature {
  return { key, values, included };
}

/**
 * The capabilities every paid tier carries, quoted from `limits`. They are
 * stated as included, never as an upgrade: relay messaging and team access are
 * baseline on every tier, so copy must not imply paying is what adds them.
 * Returns nothing when the plan set does not share a flag, so the UI can omit
 * the whole block rather than claim something the facts do not support.
 */
export function sharedPlanFeatures(plans: readonly PlanFact[] = PLAN_FACTS): PlanFeature[] {
  if (!plans.length) return [];
  const lines: PlanFeature[] = [];
  if (plans.every((plan) => plan.limits.relayMessaging)) {
    lines.push(feature("sharedMessaging"));
  }
  if (plans.every((plan) => plan.limits.teamFeatures)) {
    lines.push(feature("sharedTeam"));
  }
  return lines;
}

export const UPGRADE_PLANS: readonly UpgradePlan[] = PLAN_FACTS.map((plan, index, plans) => {
  const lower = index > 0 ? plans[index - 1] : null;
  const cloud =
    plan.tier === "ai" ? { hours: CLOUD_INCLUDED_HOURS, gib: CLOUD_INCLUDED_GIB } : null;
  return {
    tier: plan.tier,
    name: plan.name,
    highlights: planHighlights(plan.limits, cloud, lower?.limits ?? null),
    features: planFeatures(plan.limits, plan.estimatedTurnMonthlyBytes, cloud),
    lowerTierName: lower?.name ?? null,
    recommended: plan.tier === RECOMMENDED_TIER,
    priceStartsAt: plan.tier === "ai",
  };
});

/**
 * The price split into the amount the card renders large and the interval it
 * renders small beside it. Keeping them separate is what lets the price read as
 * a big number with a quiet "/ month" suffix without hand-typing either part.
 */
export interface MonthlyPriceParts {
  readonly amount: string;
  readonly interval: string;
}

/**
 * Split a monthly price for display, e.g. `{ amount: "$15", interval: "/ month" }`.
 * Amble billing is USD-only (the billing function rejects any other currency), so
 * the symbol is fixed.
 */
export function monthlyPriceParts(price: PlanPrice): MonthlyPriceParts {
  const amount = price.cents / 100;
  const value = Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
  return { amount: value, interval: price.interval === "year" ? "/ year" : "/ month" };
}

/**
 * Human-readable monthly price, e.g. "$15 / month". The single-string form is
 * kept for callers that do not lay the amount and interval out separately.
 */
export function formatMonthlyPrice(price: PlanPrice): string {
  const { amount, interval } = monthlyPriceParts(price);
  return `${amount} ${interval}`;
}

/**
 * A tier an account can hold: the two self-serve paid tiers plus `business` and the
 * `enterprise` tier. Neither team tier is sold in the app, so they appear here only to label a
 * held plan and to rank a plan change.
 */
export type HeldTierId = PaidTierId | "business" | "enterprise";

/**
 * Read any tier id an older or newer host may send. `pro` is the new spelling of the
 * `ai` tier, `enterprise` is contact-sales, and anything unrecognised is null so a caller
 * never claims an entitlement it cannot name and never throws on it.
 * COMPAT(tierIds): remove the `pro` alias once every supported host emits it natively.
 */
export function normalizeTierId(value: unknown): HeldTierId | "free" | null {
  switch (typeof value === "string" ? value.trim().toLowerCase() : value) {
    case "free":
      return "free";
    case "premium":
      return "premium";
    case "ai":
    case "pro":
      return "ai";
    case "business":
      return "business";
    case "enterprise":
      return "enterprise";
    default:
      return null;
  }
}

/** Entitlement order: premium < pro (`ai`) < business < enterprise. */
export const TIER_RANK: Readonly<Record<HeldTierId, number>> = {
  premium: 1,
  ai: 2,
  business: 3,
  enterprise: 4,
};

/** True when a held tier includes hosted Amble Cloud (Pro; Business does not include it). */
export function tierIncludesCloud(tier: HeldTierId | "free" | null): boolean {
  return tier === "ai" || tier === "enterprise";
}

export type PlanAction = "current" | "new" | "upgrade" | "downgrade";

/**
 * What moving to `target` means from `current`. A free or unknown tier is a first
 * purchase (`new`); a lower target is a `downgrade`, which billing refuses until
 * the paid period ends. A business account sees Amble Premium and Amble Pro as
 * downgrades. The card uses this to route the action and its copy.
 */
export function planAction(current: HeldTierId | "free" | null, target: PaidTierId): PlanAction {
  if (current === target) return "current";
  if (current === null || current === "free") return "new";
  return TIER_RANK[target] > TIER_RANK[current] ? "upgrade" : "downgrade";
}

/** A plain USD amount, e.g. 5000 -> "$50", 3750 -> "$37.50". */
export function formatUsdCents(cents: number): string {
  const amount = cents / 100;
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}
