import { formatUsdCents } from "./plans";
import type {
  BillingCloud,
  BillingCloudState,
  BillingCode,
  BillingFounding,
  BillingReferral,
  BillingReferralRedemption,
  BillingStatus,
  BillingUpgrade,
} from "@/desktop/host";
import { normalizeTierId, type HeldTierId, type PaidTierId, type PlanPrice } from "./plans";

const CODES = new Set<BillingCode>([
  "BILLING_SETUP_REQUIRED",
  "BILLING_HOST_REQUIRED",
  "BILLING_UNAVAILABLE",
  "BILLING_BUSY",
  "BILLING_MANAGE_EXISTING",
  "BILLING_REQUEST_INVALID",
  // COMPAT(retiredHostedModels): an older bridge may still send this code; it has no copy of its own.
  "BILLING_AI_UNAVAILABLE",
  "BILLING_TIER_UNAVAILABLE",
  "BILLING_ALREADY_SUBSCRIBED",
  "BILLING_DOWNGRADE_NOT_ALLOWED",
  "BILLING_CLOUD_INCLUDED",
  "BILLING_FOUNDING_UNAVAILABLE",
  "REFERRAL_INVALID",
  "REFERRAL_SELF",
  "REFERRAL_ALREADY_REDEEMED",
  "REFERRAL_NOT_ELIGIBLE",
  "ACCOUNT_AUTH_REQUIRED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_SERVER_CONFLICT",
  "ACCOUNT_UNAVAILABLE",
]);
/**
 * Refusals whose server-authored `message` is more useful than the typed
 * fallback because it names the exact date a change becomes possible. Every
 * other code keeps its fixed client message so a server reply cannot replace it.
 */
export const BILLING_DETAIL_CODES: ReadonlySet<string> = new Set<BillingCode>([
  "BILLING_ALREADY_SUBSCRIBED",
  "BILLING_DOWNGRADE_NOT_ALLOWED",
]);
const MAX_MESSAGE_LENGTH = 300;
const STATUSES = new Set([
  "free",
  "pending",
  "active",
  "past_due",
  "unpaid",
  "canceled",
  "incomplete",
  "incomplete_expired",
  "paused",
  "trialing",
  "unsupported",
  "expired",
  "unconfigured",
]);
const PAID = new Set(["active", "trialing", "past_due"]);
const MAX_DISPLAY_AMOUNT_CENTS = 100_000_000;
const MAX_REFERRAL_COUNT = 10_000;
const REDEMPTION_STATUSES = new Set<BillingReferralRedemption["status"]>([
  "redeemed",
  "applied",
  "paid",
  "void",
]);

/**
 * Display projection of a billing reply. `tier` is the verified purchased tier
 * and `monthlyAmounts` the display-only price per tier. No Stripe price id,
 * customer or subscription id is present, and every amount is bounded.
 */
/**
 * A bounded, display-only upgrade quote. The amounts all come from the server;
 * this projection only drops anything the server did not author.
 */
export interface PublicUpgrade {
  readonly fromTier: PaidTierId;
  readonly toTier: PaidTierId;
  readonly priceCents: number;
  readonly creditCents: number;
  readonly amountDueCents: number;
  readonly leftoverCents: number;
  readonly remainingDays: number;
  readonly periodDays: number;
  readonly leftoverPolicy: "forfeited";
}

export interface PublicReferralRedemption {
  readonly status: "redeemed" | "applied" | "paid" | "void";
  readonly amountCents: number;
}

/**
 * A bounded, display-only referral projection. The server owns the amount and
 * the counts; the referrer never sees which accounts redeemed the code.
 */
export interface PublicReferral {
  readonly code: string | null;
  readonly amountCents: number;
  /** Reward per plan; Business and Enterprise earn none (null). Premium falls back to `amountCents`. */
  readonly amountCentsByTier: Readonly<Record<"premium" | "ai" | "business", number | null>>;
  readonly friendsRedeemed: number;
  readonly friendsPaid: number;
  readonly creditGrantedCents: number;
  readonly creditPendingCents: number;
  readonly myRedemption: PublicReferralRedemption | null;
}

/** Display-only Business seat pricing; null on the status when Business is not for sale. */
export interface PublicBusinessOffer {
  readonly monthlyCentsPerSeat: number;
  readonly annualCentsPerSeat: number | null;
  readonly minSeats: number;
  readonly maxSeats: number;
}

/**
 * The Amble Cloud entitlement, shown beside the plan and never as a plan tier. Cloud is included
 * with Pro and above; `source: "addon"` is a legacy separately-billed add-on that can still be
 * active until it ends. `monthlyAmountCents` is read for compatibility and never offered.
 */
export type PublicCloud = Readonly<BillingCloud>;

export type PublicBillingStatus = Omit<
  BillingStatus,
  | "tier"
  | "monthlyAmounts"
  | "annualAmounts"
  | "business"
  | "seats"
  | "paidUntil"
  | "cancelAtPeriodEnd"
  | "upgrade"
  | "referral"
  | "cloud"
> & {
  /** The Amble Cloud entitlement, or null when the server does not report one. */
  readonly cloud: PublicCloud | null;
  readonly tier: HeldTierId | "free" | null;
  readonly monthlyAmounts: Readonly<Record<PaidTierId, number | null>>;
  /** Yearly amount per tier in cents; null hides that plan's yearly choice. */
  readonly annualAmounts: Readonly<Record<PaidTierId, number | null>>;
  readonly business: PublicBusinessOffer | null;
  /** Paid Business seat count, or null. */
  readonly seats: number | null;
  /** ISO instant the paid period ends, or null when the server cannot report one. */
  readonly paidUntil: string | null;
  /** True when the user cancelled and only the already-paid period remains. */
  readonly cancelAtPeriodEnd: boolean;
  /** True when the account has a Stripe customer, so the billing portal can open. */
  readonly hasCustomer: boolean;
  /**
   * The app store that bills the held plan, or null when the server says none does. Absent when
   * the reply does not say (an older billing function): unknown is not "none".
   */
  readonly store?: BillingStore | null;
  /** The server-owned upgrade credit quote, or null when it does not apply. */
  readonly upgrade: PublicUpgrade | null;
  /** The caller's referral code and count-only progress, or null when absent. */
  readonly referral: PublicReferral | null;
  /** Bounded server explanation for a detail-bearing refusal, else null. */
  readonly message: string | null;
};

/** A sold tier id, reading the `pro` alias as `ai`. Anything else is not a quote endpoint. */
function soldTier(value: unknown): PaidTierId | null {
  const tier = normalizeTierId(value);
  return tier === "premium" || tier === "ai" ? tier : null;
}

/** A bounded cent amount that may legitimately be zero (a credit, an amount due). */
function boundedCredit(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_DISPLAY_AMOUNT_CENTS
    ? value
    : null;
}

function boundedDays(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 366
    ? value
    : null;
}

/** Project the server's upgrade quote, dropping any field it did not author. */
function publicUpgrade(value: unknown): PublicUpgrade | null {
  const input = (value || {}) as Partial<BillingUpgrade>;
  const fromTier = soldTier(input.fromTier);
  const toTier = soldTier(input.toTier);
  if (!fromTier || !toTier) return null;
  const priceCents = boundedAmount(input.priceCents);
  const creditCents = boundedCredit(input.creditCents);
  const amountDueCents = boundedCredit(input.amountDueCents);
  const leftoverCents = boundedCredit(input.leftoverCents);
  const remainingDays = boundedDays(input.remainingDays);
  const periodDays = boundedDays(input.periodDays);
  if (
    priceCents === null ||
    creditCents === null ||
    amountDueCents === null ||
    leftoverCents === null ||
    remainingDays === null ||
    periodDays === null ||
    input.leftoverPolicy !== "forfeited"
  )
    return null;
  return Object.freeze({
    fromTier,
    toTier,
    priceCents,
    creditCents,
    amountDueCents,
    leftoverCents,
    remainingDays,
    periodDays,
    leftoverPolicy: "forfeited" as const,
  });
}

const CLOUD_STATES = new Set<BillingCloudState>([
  "none",
  "active",
  "ending",
  "included",
  "unavailable",
]);

/** Project the Amble Cloud block, dropping any field the server did not author. */
function publicCloud(value: unknown): PublicCloud | null {
  const input = (value || {}) as Partial<BillingCloud>;
  if (!CLOUD_STATES.has(input.state as BillingCloudState)) return null;
  return Object.freeze({
    state: input.state as BillingCloudState,
    // COMPAT(cloudAddon): "pro" is the new spelling of "ai"; "addon" is the retired add-on.
    source:
      input.source === "ai" || input.source === "pro"
        ? "ai"
        : input.source === "addon"
          ? "addon"
          : null,
    monthlyAmountCents: boundedAmount(input.monthlyAmountCents),
    paidUntil: boundedPaidUntil(input.paidUntil),
    cancelAtPeriodEnd: input.cancelAtPeriodEnd === true,
    overlap: input.overlap === true,
  });
}

/** Project the Business offer; a partial or out-of-range one hides Business checkout. */
function publicBusiness(value: unknown): PublicBusinessOffer | null {
  const input = (value || {}) as NonNullable<BillingStatus["business"]>;
  const monthly = boundedAmount(input.monthlyCentsPerSeat);
  const min = input.minSeats;
  const max = input.maxSeats;
  if (
    monthly === null ||
    typeof min !== "number" ||
    typeof max !== "number" ||
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(max) ||
    min < 1 ||
    max < min ||
    max > 10_000
  )
    return null;
  return Object.freeze({
    monthlyCentsPerSeat: monthly,
    annualCentsPerSeat: boundedAmount(input.annualCentsPerSeat),
    minSeats: min,
    maxSeats: max,
  });
}

/** Project the referral progress, dropping any field the server did not author. */
function publicReferral(value: unknown): PublicReferral | null {
  const input = (value || {}) as Partial<BillingReferral>;
  const count = (candidate: unknown): number | null =>
    typeof candidate === "number" &&
    Number.isSafeInteger(candidate) &&
    candidate >= 0 &&
    candidate <= MAX_REFERRAL_COUNT
      ? candidate
      : null;
  const amountCents = boundedAmount(input.amountCents);
  const friendsRedeemed = count(input.friendsRedeemed);
  const friendsPaid = count(input.friendsPaid);
  const creditGrantedCents = boundedCredit(input.creditGrantedCents);
  const creditPendingCents = boundedCredit(input.creditPendingCents);
  if (
    amountCents === null ||
    friendsRedeemed === null ||
    friendsPaid === null ||
    creditGrantedCents === null ||
    creditPendingCents === null
  )
    return null;
  const mine = input.myRedemption;
  const mineAmount = mine ? boundedAmount(mine.amountCents) : null;
  const myRedemption =
    mine && REDEMPTION_STATUSES.has(mine.status) && mineAmount !== null
      ? Object.freeze({ status: mine.status, amountCents: mineAmount })
      : null;
  const byTier = input.amountCentsByTier || {};
  return Object.freeze({
    amountCentsByTier: Object.freeze({
      premium: boundedAmount(byTier.premium) ?? amountCents,
      ai: boundedAmount(byTier.ai ?? byTier.pro),
      business: boundedAmount(byTier.business),
    }),
    code:
      typeof input.code === "string" && /^AMBLE-[A-HJ-NP-Z2-9]{6}$/.test(input.code)
        ? input.code
        : null,
    amountCents,
    friendsRedeemed,
    friendsPaid,
    creditGrantedCents,
    creditPendingCents,
    myRedemption,
  });
}

/**
 * Bound the server-authored refusal message. Only a detail-bearing code may
 * carry one, and only a short, non-empty string is kept.
 */
function boundedMessage(value: unknown, code: BillingCode | null): string | null {
  if (!code || !BILLING_DETAIL_CODES.has(code)) return null;
  return typeof value === "string" && value.length > 0 && value.length <= MAX_MESSAGE_LENGTH
    ? value
    : null;
}

/**
 * Stripe sends the period end as an ISO instant. Keep only a parseable value so
 * a malformed or oversized reply cannot reach the UI.
 */
function boundedPaidUntil(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function boundedAmount(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_DISPLAY_AMOUNT_CENTS
    ? value
    : null;
}

/** An unknown tier from an older or newer host is null (no entitlement claimed), never a throw. */
function boundedTier(value: unknown): HeldTierId | "free" | null {
  return normalizeTierId(value);
}

/** `store` only when the reply states it; an omitted or unrecognised value stays absent. */
function reportedStore(value: unknown): { readonly store?: BillingStore | null } {
  return value === null || value === "apple" || value === "google" ? { store: value } : {};
}

/** Coerce an untrusted IPC value into the display-only billing projection. */
export function publicBillingStatus(value: unknown): PublicBillingStatus {
  // `hasCustomer` and `store` are declared here, not on the shared desktop host type.
  const input = (value || {}) as Partial<BillingStatus> & {
    readonly hasCustomer?: unknown;
    readonly store?: unknown;
    readonly monthlyAmounts?: {
      readonly premium?: unknown;
      readonly ai?: unknown;
      readonly pro?: unknown;
    } | null;
  };
  const amounts: { readonly premium?: unknown; readonly ai?: unknown; readonly pro?: unknown } =
    input.monthlyAmounts || {};
  const code =
    typeof input.code === "string" && CODES.has(input.code as BillingCode)
      ? (input.code as BillingCode)
      : null;
  return Object.freeze({
    enabled: input.enabled === true,
    status:
      typeof input.status === "string" && STATUSES.has(input.status)
        ? input.status
        : "unconfigured",
    interval: input.interval === "month" || input.interval === "year" ? input.interval : null,
    tier: boundedTier(input.tier),
    monthlyAmounts: Object.freeze({
      premium: boundedAmount(amounts.premium),
      ai: boundedAmount(amounts.ai ?? amounts.pro),
    }),
    ...reportedFounding(input),
    annualAmounts: Object.freeze({
      premium: boundedAmount(input.annualAmounts?.premium),
      ai: boundedAmount(input.annualAmounts?.ai ?? input.annualAmounts?.pro),
    }),
    business: publicBusiness(input.business),
    seats:
      typeof input.seats === "number" && Number.isSafeInteger(input.seats) && input.seats > 0
        ? input.seats
        : null,
    aiAvailable: input.aiAvailable !== false,
    aiTier: input.aiTier === true,
    paidUntil: boundedPaidUntil(input.paidUntil),
    cancelAtPeriodEnd: input.cancelAtPeriodEnd === true,
    hasCustomer: input.hasCustomer === true,
    ...reportedStore(input.store),
    upgrade: publicUpgrade(input.upgrade),
    referral: publicReferral(input.referral),
    cloud: publicCloud(input.cloud),
    message: boundedMessage(input.message, code),
    code,
  });
}

/**
 * The only fields current-tier detection reads, so both the normalized projection
 * and a raw bridge reply satisfy it.
 */
interface BillingTierView {
  readonly enabled: boolean;
  readonly status: string;
  readonly tier?: HeldTierId | "free" | null;
  readonly aiTier: boolean;
}

/**
 * Which paid tier the account is on, from the verified per-tier field. Null means
 * unknown (billing not configured or unreachable), so no tier is marked and the
 * checkout action reports its own error.
 */
export function currentTierFromBilling(status: BillingTierView | null): HeldTierId | "free" | null {
  if (!status || !status.enabled) return null;
  // The verified per-tier field is the account licence the server resolved (a
  // Stripe subscription, a mobile purchase, or an out-of-band grant). It is
  // authoritative on its own: a licence with no Stripe subscription lifecycle
  // still reports `status: "free"`, so gating on that first would show a paid
  // account as Free. COMPAT(billingTier) keeps the legacy fallback below.
  if (
    status.tier === "premium" ||
    status.tier === "business" ||
    status.tier === "enterprise" ||
    status.tier === "ai"
  )
    return status.tier;
  if (!PAID.has(status.status)) return "free";
  // COMPAT(billingTier): a bridge/server that predates per-tier prices reports
  // only `aiTier` for its single offer. Remove once the bridge always sends `tier`.
  return status.aiTier ? "ai" : "premium";
}

/** The server's founding block, or nothing: a malformed reply must never quote a price. */
export function publicFounding(value: unknown): BillingFounding | null {
  const input = (value || {}) as Partial<BillingFounding>;
  const { priceCents, limit, remaining, member } = input;
  if (!Number.isSafeInteger(priceCents) || !(priceCents! > 0)) return null;
  if (!Number.isSafeInteger(limit) || !(limit! > 0)) return null;
  if (member === true)
    return { priceCents: priceCents!, limit: limit!, member: true, remaining: null };
  if (!Number.isSafeInteger(remaining) || !(remaining! > 0) || remaining! > limit!) return null;
  return { priceCents: priceCents!, limit: limit!, member: false, remaining: remaining! };
}

function reportedFounding(input: {
  readonly founding?: unknown;
  readonly heldPriceCents?: unknown;
}): Pick<BillingStatus, "founding" | "heldPriceCents"> {
  const founding = publicFounding(input.founding);
  const held = input.heldPriceCents;
  return {
    ...(founding ? { founding } : {}),
    ...(typeof held === "number" && Number.isSafeInteger(held) && held > 0
      ? { heldPriceCents: held }
      : {}),
  };
}

/**
 * The real monthly price a card may show, when the billing status carries that
 * tier's display amount. A reply without a per-tier amount shows no price.
 */
export function planMonthlyPrice(
  status: PublicBillingStatus | null,
  tier: PaidTierId,
): PlanPrice | null {
  if (!status?.enabled) return null;
  const cents = status.monthlyAmounts[tier];
  return typeof cents === "number" ? { cents, interval: "month" } : null;
}

/** The real yearly price a card may show, or null when that plan has no yearly price. */
export function planAnnualPrice(
  status: PublicBillingStatus | null,
  tier: PaidTierId,
): PlanPrice | null {
  if (!status?.enabled) return null;
  const cents = status.annualAmounts[tier];
  return typeof cents === "number" ? { cents, interval: "year" } : null;
}

/** The referral reward for a plan, or null when that plan has none (Business). */
export function referralAmountForTier(
  referral: PublicReferral,
  tier: HeldTierId | "free" | null,
): number | null {
  if (tier === "business" || tier === "enterprise") return null;
  if (tier === "ai") return referral.amountCentsByTier.ai ?? referral.amountCents;
  return referral.amountCentsByTier.premium ?? referral.amountCents;
}

/**
 * True when a Stripe subscription lifecycle backs the tier, so it can be managed
 * in the billing portal. A licence-only account (mobile purchase or grant) has a
 * tier but no Stripe subscription, so cancel is not offered for it.
 */
export function subscriptionIsManaged(status: { readonly status: string } | null): boolean {
  return (
    status?.status === "active" || status?.status === "trialing" || status?.status === "past_due"
  );
}

/** An app store that bills a plan bought in a phone app. */
export type BillingStore = "apple" | "google";

/**
 * True when the billing portal can open for this account. `status` describes only the
 * subscription recorded for the computer asking, while the Stripe customer belongs to the
 * account: a plan bought on another computer reads "free" here and is still managed there.
 */
export function billingPortalAvailable(
  status: { readonly status: string; readonly hasCustomer?: boolean } | null,
): boolean {
  return status?.hasCustomer === true || subscriptionIsManaged(status);
}

/**
 * True when cancelling belongs to the billing portal: this computer's own subscription, or the
 * account's Stripe customer when the server says no app store bills the plan. A reply that does
 * not report a store is not enough.
 */
export function cancelsInPortal(
  status: {
    readonly status: string;
    readonly hasCustomer?: boolean;
    readonly store?: BillingStore | null;
  } | null,
): boolean {
  if (subscriptionIsManaged(status)) return true;
  return billingPortalAvailable(status) && status?.store === null;
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/**
 * UTC display date for a billing instant, e.g. "16 Oct 2026". UTC keeps the date
 * identical across devices and test environments. Null when the value is absent
 * or unparseable.
 */
export function formatBillingDate(value: string | null): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const date = new Date(time);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** The founding price this account holds, or null when it is not a founding member. */
export function foundingMemberCents(
  status: { readonly founding?: BillingFounding | null } | null,
): number | null {
  return status?.founding?.member === true ? status.founding.priceCents : null;
}

export function foundingCancelWarning(cents: number): string {
  return `You will lose your founding price of ${formatUsdCents(cents)} a month. If you subscribe again later, you pay the normal price.`;
}
