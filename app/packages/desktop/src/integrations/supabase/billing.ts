/**
 * Main-only Stripe checkout transport for the desktop upgrade section. The
 * renderer never supplies the Supabase URL, host identity, Auth token or a
 * Stripe URL: it only chooses an action and, for checkout, one of the two
 * server-owned tiers. The billing function is the same `amble-billing` endpoint
 * the legacy desktop shell uses. `interval` (month or year) and Business `seats`
 * are validated here and again on the server, which owns every price.
 */
export type BillingAction =
  | "status"
  | "refresh"
  | "checkout"
  | "portal"
  | "upgrade"
  | "referral"
  | "redeem";
export type BillingInterval = "month" | "year";
export type BillingTier = "premium" | "ai";
/** COMPAT(tierIds): `pro` is the newer spelling of `ai`; `business` and `enterprise` are team tiers. */
export type BillingHeldTier = BillingTier | "business" | "enterprise";
/** A checkout may select a self-serve plan, per-seat Business, or the legacy Amble Cloud add-on. */
export type BillingCheckoutTier = BillingTier | "business" | "cloud";
export type BillingCode =
  | "BILLING_SETUP_REQUIRED"
  | "BILLING_UNAVAILABLE"
  | "BILLING_BUSY"
  | "BILLING_MANAGE_EXISTING"
  | "BILLING_REQUEST_INVALID"
  | "BILLING_AI_UNAVAILABLE"
  | "BILLING_TIER_UNAVAILABLE"
  | "BILLING_ALREADY_SUBSCRIBED"
  | "BILLING_DOWNGRADE_NOT_ALLOWED"
  | "BILLING_CLOUD_INCLUDED"
  | "BILLING_FOUNDING_UNAVAILABLE"
  | "REFERRAL_INVALID"
  | "REFERRAL_SELF"
  | "REFERRAL_ALREADY_REDEEMED"
  | "REFERRAL_NOT_ELIGIBLE"
  | "ACCOUNT_AUTH_REQUIRED"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_SERVER_CONFLICT"
  | "ACCOUNT_UNAVAILABLE";

/**
 * The server-owned Pro -> Amble AI credit quote. Every amount is computed on the
 * server from the verified paid term and the configured prices, so a renderer
 * can display the credit but cannot choose or inflate it. `leftoverCents` is the
 * credit beyond the AI price; `leftoverPolicy` says it is forfeited, because a
 * one-time Stripe discount cannot be carried past the invoice it reduces.
 */
export interface BillingUpgrade {
  readonly fromTier: BillingTier;
  readonly toTier: BillingTier;
  readonly priceCents: number;
  readonly creditCents: number;
  readonly amountDueCents: number;
  readonly leftoverCents: number;
  readonly remainingDays: number;
  readonly periodDays: number;
  readonly leftoverPolicy: "forfeited";
}

export interface BillingFounding {
  readonly priceCents: number;
  readonly limit: number;
  readonly member: boolean;
  readonly remaining: number | null;
}

export interface BillingReferralRedemption {
  readonly status: "redeemed" | "applied" | "paid" | "void";
  readonly amountCents: number;
}

/**
 * Display-only referral progress. The per-reward amount is server config and no
 * friend identity crosses IPC: the referrer sees counts only. `code` is null
 * when the server could not mint or report one.
 */
export interface BillingReferral {
  readonly code: string | null;
  readonly amountCents: number;
  /** Reward per plan; null when that plan earns none (Business). */
  readonly amountCentsByTier: Readonly<Record<"premium" | "ai" | "business", number | null>>;
  readonly friendsRedeemed: number;
  readonly friendsPaid: number;
  readonly creditGrantedCents: number;
  readonly creditPendingCents: number;
  readonly myRedemption: BillingReferralRedemption | null;
}

/**
 * The Amble Cloud add-on, reported beside (never inside) the plan tier. `included` means the
 * held Amble AI plan carries Cloud, so no second charge exists; `unavailable` means the server
 * could not read the add-on record. `monthlyAmountCents` is null when Cloud is not for sale.
 */
export type BillingCloudState = "none" | "active" | "ending" | "included" | "unavailable";
export interface BillingCloud {
  readonly state: BillingCloudState;
  readonly source: "ai" | "addon" | null;
  readonly monthlyAmountCents: number | null;
  readonly paidUntil: string | null;
  readonly cancelAtPeriodEnd: boolean;
  readonly overlap: boolean;
}

export interface BillingStatus {
  readonly founding?: BillingFounding;
  readonly heldPriceCents?: number;
  readonly enabled: boolean;
  readonly status: string;
  readonly interval: BillingInterval | null;
  /** The verified purchased tier, or null when the server cannot name it. */
  readonly tier: BillingHeldTier | null;
  /**
   * Display-only monthly amount per tier. No Stripe price id, customer or
   * subscription id crosses IPC. Null means the tier has no configured price.
   */
  readonly monthlyAmounts: Readonly<Record<BillingTier, number | null>>;
  /** Yearly amount per tier; null when the yearly price is not configured. */
  readonly annualAmounts: Readonly<Record<BillingTier, number | null>>;
  /** Business per-seat prices and seat bounds, or null when Business is not for sale. */
  readonly business: {
    readonly monthlyCentsPerSeat: number;
    readonly annualCentsPerSeat: number | null;
    readonly minSeats: number;
    readonly maxSeats: number;
  } | null;
  /** The paid Business seat count, or null. */
  readonly seats: number | null;
  readonly aiAvailable: boolean;
  readonly aiTier: boolean;
  /** True when the account has a Stripe customer, so the billing portal can open. */
  readonly hasCustomer: boolean;
  /**
   * The app store that bills the held plan, or null when the server says none does. Absent when
   * the reply does not say (an older billing function): unknown is not "none".
   */
  readonly store?: "apple" | "google" | null;
  /** ISO instant the paid period ends, or null when the server cannot report one. */
  readonly paidUntil: string | null;
  /** True when the user cancelled and only the already-paid period remains. */
  readonly cancelAtPeriodEnd: boolean;
  /** The server-owned upgrade credit quote, or null when it does not apply. */
  readonly upgrade: BillingUpgrade | null;
  /** The caller's referral code and count-only progress, or null when absent. */
  readonly referral: BillingReferral | null;
  /** The Amble Cloud add-on, or null when the server does not report one. */
  readonly cloud: BillingCloud | null;
  /** Bounded server explanation for a detail-bearing refusal, else null. */
  readonly message: string | null;
  readonly code: BillingCode | null;
}

export interface BillingRequest {
  readonly action: BillingAction;
  readonly hostId: string;
  readonly accessToken: string;
  readonly interval?: BillingInterval;
  readonly tier?: BillingCheckoutTier;
  /** Whole seats, only for a Business checkout. */
  readonly seats?: number;
  /** The friend's code, only for a redemption. SQL owns normalization. */
  readonly code?: string;
  /** Checkout only: the app showed the founding price, so the server must honour or refuse it. */
  readonly founding?: true;
}

export interface BillingTransport {
  request(input: BillingRequest): Promise<BillingStatus>;
}

const CODES = new Set<string>([
  "BILLING_SETUP_REQUIRED",
  "BILLING_UNAVAILABLE",
  "BILLING_BUSY",
  "BILLING_MANAGE_EXISTING",
  "BILLING_REQUEST_INVALID",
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
 * Refusals whose server-authored `message` carries an actionable detail (the
 * date a change becomes possible). Every other code keeps its typed client
 * message so an unexpected server reply cannot replace it.
 */
const DETAIL_CODES = new Set<BillingCode>([
  "BILLING_ALREADY_SUBSCRIBED",
  "BILLING_DOWNGRADE_NOT_ALLOWED",
]);
const MAX_MESSAGE_LENGTH = 300;
const TIERS = new Set<BillingTier>(["premium", "ai"]);
const SEATS_MAX = 10_000;

/** A held tier as the server names it; `pro` reads as `ai`. Unknown values are null. */
function heldTier(value: unknown): BillingHeldTier | null {
  if (value === "pro") return "ai";
  return value === "premium" || value === "ai" || value === "business" || value === "enterprise"
    ? value
    : null;
}

function publicBusiness(value: unknown): BillingStatus["business"] {
  const input = (value || {}) as Record<string, unknown>;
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
    max > SEATS_MAX
  )
    return null;
  return Object.freeze({
    monthlyCentsPerSeat: monthly,
    annualCentsPerSeat: boundedAmount(input.annualCentsPerSeat),
    minSeats: min,
    maxSeats: max,
  });
}
const MAX_DISPLAY_AMOUNT_CENTS = 100_000_000;
const MAX_REFERRAL_COUNT = 10_000;
// The same bounded shape main sends and the server re-validates.
const REFERRAL_CODE = /^[A-Za-z0-9-]{4,40}$/;
const REDEMPTION_STATUSES = new Set<BillingReferralRedemption["status"]>([
  "redeemed",
  "applied",
  "paid",
  "void",
]);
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
const HOST = /^[a-f0-9-]{36}$/i;
const TOKEN = /^[A-Za-z0-9._-]{20,16384}$/;
const ATTEMPTS = new Set<BillingAction>([
  "status",
  "refresh",
  "checkout",
  "portal",
  "upgrade",
  "referral",
  "redeem",
]);

export class BillingError extends Error {
  constructor(
    readonly code: BillingCode,
    readonly detail?: string,
  ) {
    super(`${code}: Billing request could not be completed.`);
    this.name = "BillingError";
  }
}

/** Bound the server-authored refusal message; only a detail-bearing code may carry one. */
function boundedMessage(value: unknown, code: BillingCode | null): string | null {
  if (!code || !DETAIL_CODES.has(code)) return null;
  return typeof value === "string" && value.length > 0 && value.length <= MAX_MESSAGE_LENGTH
    ? value
    : null;
}

function boundedAmount(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value <= MAX_DISPLAY_AMOUNT_CENTS
    ? value
    : null;
}

/** Keep only a parseable period end so a malformed Stripe reply cannot reach the renderer. */
function boundedPaidUntil(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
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

/** Project the upgrade quote, dropping anything the server did not author. */
function publicUpgrade(value: unknown): BillingUpgrade | null {
  const input = (value || {}) as Partial<BillingUpgrade>;
  if (!TIERS.has(input.fromTier as BillingTier) || !TIERS.has(input.toTier as BillingTier))
    return null;
  const priceCents = boundedAmount(input.priceCents);
  const creditCents = boundedCredit(input.creditCents);
  const amountDueCents = boundedCredit(input.amountDueCents);
  const leftoverCents = boundedCredit(input.leftoverCents);
  const days = (candidate: unknown): number | null =>
    typeof candidate === "number" &&
    Number.isFinite(candidate) &&
    candidate >= 0 &&
    candidate <= 366
      ? candidate
      : null;
  const remainingDays = days(input.remainingDays);
  const periodDays = days(input.periodDays);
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
    fromTier: input.fromTier as BillingTier,
    toTier: input.toTier as BillingTier,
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

/** Project the Amble Cloud block, dropping anything the server did not author. */
export function publicCloud(value: unknown): BillingCloud | null {
  const input = (value || {}) as Partial<BillingCloud>;
  if (!CLOUD_STATES.has(input.state as BillingCloudState)) return null;
  const source = input.source === "ai" || input.source === "addon" ? input.source : null;
  return Object.freeze({
    state: input.state as BillingCloudState,
    source,
    monthlyAmountCents: boundedAmount(input.monthlyAmountCents),
    paidUntil: boundedPaidUntil(input.paidUntil),
    cancelAtPeriodEnd: input.cancelAtPeriodEnd === true,
    overlap: input.overlap === true,
  });
}

/** Project the referral progress, dropping anything the server did not author. */
export function publicReferral(value: unknown): BillingReferral | null {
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
  const byTier = (input.amountCentsByTier || {}) as Record<string, unknown>;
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

/** The founding block and a retired held price, only when the reply states a sound one. */
function reportedFounding(input: {
  readonly founding?: unknown;
  readonly heldPriceCents?: unknown;
}): Pick<BillingStatus, "founding" | "heldPriceCents"> {
  const value = (input.founding || {}) as Partial<BillingFounding>;
  const priceCents = boundedAmount(value.priceCents);
  const limit = boundedAmount(value.limit);
  const remaining = value.member === true ? null : boundedAmount(value.remaining);
  const held = boundedAmount(input.heldPriceCents);
  const founding =
    priceCents !== null && limit !== null && (value.member === true || remaining !== null)
      ? Object.freeze({ priceCents, limit, member: value.member === true, remaining })
      : null;
  return {
    ...(founding ? { founding } : {}),
    ...(held !== null ? { heldPriceCents: held } : {}),
  };
}

/** `store` only when the reply states it; an omitted or unrecognised value stays absent. */
function reportedStore(value: unknown): Pick<BillingStatus, "store"> {
  return value === null || value === "apple" || value === "google" ? { store: value } : {};
}

/** Project only display-safe billing fields. No price id, customer or Stripe id crosses IPC. */
export function publicBillingStatus(value: unknown): BillingStatus {
  const input = (value || {}) as Partial<BillingStatus> & {
    readonly monthlyAmounts?: Partial<Record<BillingTier | "pro", unknown>>;
    readonly annualAmounts?: Partial<Record<BillingTier | "pro", unknown>>;
    readonly business?: unknown;
    readonly seats?: unknown;
  };
  const annual: Partial<Record<BillingTier | "pro", unknown>> = input.annualAmounts || {};
  const amounts: Partial<Record<BillingTier, unknown>> = input.monthlyAmounts || {};
  const code =
    typeof input.code === "string" && CODES.has(input.code) ? (input.code as BillingCode) : null;
  return Object.freeze({
    enabled: input.enabled === true,
    status:
      typeof input.status === "string" && STATUSES.has(input.status)
        ? input.status
        : "unconfigured",
    interval: input.interval === "month" || input.interval === "year" ? input.interval : null,
    tier: heldTier(input.tier),
    monthlyAmounts: Object.freeze({
      premium: boundedAmount(amounts.premium),
      ai: boundedAmount(amounts.ai),
    }),
    annualAmounts: Object.freeze({
      premium: boundedAmount(annual.premium),
      ai: boundedAmount(annual.ai ?? annual.pro),
    }),
    business: publicBusiness(input.business),
    seats:
      typeof input.seats === "number" && Number.isSafeInteger(input.seats) && input.seats > 0
        ? input.seats
        : null,
    aiAvailable: input.aiAvailable !== false,
    aiTier: input.aiTier === true,
    hasCustomer: input.hasCustomer === true,
    ...reportedStore(input.store),
    ...reportedFounding(input),
    paidUntil: boundedPaidUntil(input.paidUntil),
    cancelAtPeriodEnd: input.cancelAtPeriodEnd === true,
    upgrade: publicUpgrade(input.upgrade),
    referral: publicReferral(input.referral),
    cloud: publicCloud(input.cloud),
    message: boundedMessage(input.message, code),
    code,
  });
}

function assertConfig(config: { projectUrl: string; publishableKey: string }): void {
  const key = config.publishableKey;
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]{16,512}$/.test(key);
  if (!publicKey && key?.startsWith("eyJ") && key.length <= 8192) {
    try {
      publicKey =
        JSON.parse(Buffer.from(key.split(".")[1]!, "base64url").toString()).role === "anon";
    } catch {
      publicKey = false;
    }
  }
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(config.projectUrl) || !publicKey)
    throw new BillingError("BILLING_SETUP_REQUIRED");
}

async function readBounded(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65_536) throw new BillingError("BILLING_UNAVAILABLE");
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function billingFoundingInvalid(
  action: unknown,
  interval: unknown,
  tier: unknown,
  founding: unknown,
): boolean {
  return (
    founding !== undefined &&
    (founding !== true || action !== "checkout" || interval !== "month" || tier !== "premium")
  );
}

function validateInput(input: BillingRequest): void {
  if (!ATTEMPTS.has(input.action)) throw new BillingError("BILLING_REQUEST_INVALID");
  if (!HOST.test(input.hostId) || !TOKEN.test(input.accessToken))
    throw new BillingError("ACCOUNT_AUTH_REQUIRED");
  if (input.action === "checkout" && input.interval !== "month" && input.interval !== "year")
    throw new BillingError("BILLING_REQUEST_INVALID");
  // Seats belong to a Business checkout only, as a bounded whole number; the server owns the range.
  if (input.tier === "business" && input.action === "checkout") {
    if (
      !Number.isSafeInteger(input.seats) ||
      (input.seats as number) < 1 ||
      (input.seats as number) > SEATS_MAX
    )
      throw new BillingError("BILLING_REQUEST_INVALID");
  } else if (input.seats !== undefined) throw new BillingError("BILLING_REQUEST_INVALID");
  if (input.action !== "checkout" && input.interval !== undefined)
    throw new BillingError("BILLING_REQUEST_INVALID");
  // A tier is only meaningful for a checkout or an upgrade, and only a
  // server-owned id is accepted. An upgrade must name its target tier.
  // The Amble Cloud add-on is selectable at checkout only; it is never a plan change.
  if (
    input.tier !== undefined &&
    ((input.action !== "checkout" && input.action !== "upgrade") ||
      !(
        TIERS.has(input.tier as BillingTier) ||
        (input.action === "checkout" && (input.tier === "cloud" || input.tier === "business"))
      ))
  )
    throw new BillingError("BILLING_REQUEST_INVALID");
  if (input.action === "upgrade" && input.tier === undefined)
    throw new BillingError("BILLING_REQUEST_INVALID");
  // A redemption carries only its bounded code; no other action may carry one.
  if (input.action === "redeem") {
    if (typeof input.code !== "string" || !REFERRAL_CODE.test(input.code))
      throw new BillingError("BILLING_REQUEST_INVALID");
  } else if (input.code !== undefined) throw new BillingError("BILLING_REQUEST_INVALID");
  if (billingFoundingInvalid(input.action, input.interval, input.tier, input.founding))
    throw new BillingError("BILLING_REQUEST_INVALID");
}

/** Only a Stripe-hosted URL may leave main, and only for its matching action. */
function stripeHostedUrl(action: "checkout" | "portal", value: unknown): string {
  const result = value as { url?: unknown; kind?: unknown };
  if (typeof result?.url !== "string" || result.url.length > 8192 || result.kind !== action)
    throw new BillingError("BILLING_UNAVAILABLE");
  const url = new URL(result.url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hostname !== (action === "checkout" ? "checkout.stripe.com" : "billing.stripe.com")
  )
    throw new BillingError("BILLING_UNAVAILABLE");
  return url.href;
}

export function createBillingTransport(
  config: { projectUrl: string; publishableKey: string },
  openUrl: (url: string) => Promise<void>,
  fetcher: typeof fetch = fetch,
): BillingTransport {
  assertConfig(config);
  const endpoint = `${config.projectUrl}/functions/v1/amble-billing`;

  async function call(body: Record<string, unknown>, accessToken: string): Promise<unknown> {
    let response: Response;
    try {
      response = await fetcher(endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new BillingError("BILLING_UNAVAILABLE");
    }
    const raw = await readBounded(response);
    let data: unknown = null;
    if (raw) {
      try {
        data = JSON.parse(raw);
      } catch {
        throw new BillingError("BILLING_UNAVAILABLE");
      }
    }
    if (!response.ok) {
      const payload = data as { code?: unknown; message?: unknown } | null;
      const code = payload?.code;
      if (typeof code === "string" && CODES.has(code)) {
        const detail =
          typeof payload?.message === "string" && payload.message !== code
            ? payload.message
            : undefined;
        throw new BillingError(code as BillingCode, detail);
      }
      if (response.status === 401 || response.status === 403)
        throw new BillingError("ACCOUNT_AUTH_REQUIRED");
      throw new BillingError("BILLING_UNAVAILABLE");
    }
    return data;
  }

  return {
    async request(input: BillingRequest): Promise<BillingStatus> {
      try {
        validateInput(input);
        const value = await call(
          {
            hostId: input.hostId,
            action: input.action,
            ...(input.action === "checkout"
              ? {
                  interval: input.interval,
                  ...(input.tier ? { tier: input.tier } : {}),
                  ...(input.tier === "business" ? { seats: input.seats } : {}),
                  ...(input.founding ? { founding: true } : {}),
                }
              : {}),
            ...(input.action === "upgrade" ? { tier: input.tier } : {}),
            ...(input.action === "redeem" ? { code: input.code } : {}),
          },
          input.accessToken,
        );
        if (input.action === "checkout" || input.action === "portal") {
          await openUrl(stripeHostedUrl(input.action, value));
          return publicBillingStatus(
            await call({ hostId: input.hostId, action: "status" }, input.accessToken),
          );
        }
        return publicBillingStatus(value);
      } catch (error) {
        const code = error instanceof BillingError ? error.code : "BILLING_UNAVAILABLE";
        const detail = error instanceof BillingError ? error.detail : undefined;
        return publicBillingStatus({
          code: code === "ACCOUNT_UNAVAILABLE" ? "BILLING_UNAVAILABLE" : code,
          ...(detail ? { message: detail } : {}),
        });
      }
    },
  };
}
