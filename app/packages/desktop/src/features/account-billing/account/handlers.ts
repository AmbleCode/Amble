import { billingFoundingInvalid } from "../../../integrations/supabase/billing.js";
import type { AccountController } from "./controller.js";
function isAccountProvider(value: unknown): value is "apple" | "github" | "google" {
  return value === "apple" || value === "github" || value === "google";
}

function parseRequest(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("ACCOUNT_REQUEST_INVALID");
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !["action", "value"].includes(key)))
    throw new Error("ACCOUNT_REQUEST_INVALID");
  return value;
}

async function signOutAndClearPairings(
  controller: AccountController,
  beforeSignOut: () => void | Promise<void>,
) {
  let cleanup: void | Promise<void>;
  try {
    cleanup = beforeSignOut();
  } catch {
    cleanup = Promise.reject(new Error("ACCOUNT_STORAGE_UNAVAILABLE"));
  }
  const results = await Promise.allSettled([controller.signOut(), cleanup]);
  if (results[0].status === "rejected") throw results[0].reason;
  if (results[1].status === "rejected") throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  return results[0].value;
}

/** Only the trusted app's top-level frame may operate its account. No tokens leave main. */
export function createAccountHandler(
  controller: AccountController,
  trusted: (event: unknown) => boolean,
  beforeSignOut: () => void | Promise<void> = () => {},
  onProviderSignedIn: () => void = () => {},
) {
  return async (event: unknown, input: unknown) => {
    if (!trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    const value = parseRequest(input);
    switch (value.action) {
      case "status":
      case "refresh":
      case "signOut":
      case "cancelSignIn":
        if ("value" in value) throw new Error("ACCOUNT_REQUEST_INVALID");
        if (value.action === "status") return controller.readStatus();
        if (value.action === "refresh") return controller.refresh();
        if (value.action === "cancelSignIn") return controller.cancelSignIn();
        return signOutAndClearPairings(controller, beforeSignOut);
      case "signInWithProvider": {
        if (!isAccountProvider(value.value)) throw new Error("ACCOUNT_REQUEST_INVALID");
        const status = await controller.signInWithProvider(value.value);
        // The provider completed in the browser. The window owner raises Amble
        // Studio so the user does not have to find it after the redirect.
        if (status.phase === "connected") onProviderSignedIn();
        return status;
      }
      case "startEmail":
        if (
          typeof value.value !== "string" ||
          value.value.length > 320 ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.value)
        )
          throw new Error("ACCOUNT_REQUEST_INVALID");
        return controller.startEmail(value.value);
      case "verifyEmail":
        if (typeof value.value !== "string" || !/^\d{6,10}$/.test(value.value))
          throw new Error("ACCOUNT_REQUEST_INVALID");
        return controller.verifyEmail(value.value);
      default:
        throw new Error("ACCOUNT_REQUEST_INVALID");
    }
  };
}

/**
 * Password capability for the trusted top frame. The credential is validated
 * here and exchanged once by Main; it is never persisted, echoed in status or
 * written to logs.
 */
export function createAccountPasswordHandler(
  controller: AccountController,
  trusted: (event: unknown) => boolean,
) {
  return async (event: unknown, input: unknown) => {
    if (!trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error("ACCOUNT_REQUEST_INVALID");
    const value = input as Record<string, unknown>;
    if (Object.keys(value).some((key) => key !== "email" && key !== "password"))
      throw new Error("ACCOUNT_REQUEST_INVALID");
    if (
      typeof value.email !== "string" ||
      value.email.length > 320 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email)
    )
      throw new Error("ACCOUNT_EMAIL_INVALID");
    if (typeof value.password !== "string" || !value.password || value.password.length > 1024)
      throw new Error("ACCOUNT_PASSWORD_INVALID");
    return controller.signInWithPassword(value.email.trim(), value.password);
  };
}

const BILLING_ACTIONS = [
  "status",
  "refresh",
  "checkout",
  "portal",
  "upgrade",
  "referral",
  "redeem",
] as const;
const BILLING_TIERS = ["premium", "ai"] as const;
// The Amble Cloud add-on is selectable at checkout only; it is never a plan change.
const BILLING_CHECKOUT_TIERS = [...BILLING_TIERS, "cloud", "business"] as const;
// The same bounded shape the billing transport and the server re-validate.
const REFERRAL_CODE = /^[A-Za-z0-9-]{4,40}$/;
type BillingRequestAction = (typeof BILLING_ACTIONS)[number];
type BillingRequestTier = (typeof BILLING_CHECKOUT_TIERS)[number];

/** A tier accompanies only a checkout (plans or the Amble Cloud add-on) or an upgrade (plans). */
function billingTierRejected(action: unknown, tier: unknown): boolean {
  if (tier === undefined) return false;
  if (action === "checkout") return !(BILLING_CHECKOUT_TIERS as readonly unknown[]).includes(tier);
  if (action === "upgrade") return !(BILLING_TIERS as readonly unknown[]).includes(tier);
  return true;
}

/**
 * Billing capability for the trusted top frame. The renderer never supplies the
 * host identity, access token or a Stripe URL; it may only choose an action, the
 * monthly interval, and (for checkout or upgrade) one of the two server-owned
 * tiers. The tier selects a price server-side, and the upgrade credit is computed
 * server-side, so a renderer can neither pair a tier with a price nor choose the
 * credit it is granted. The founding flag asks the server to honor the displayed offer.
 */
export function createAccountBillingHandler(
  controller: AccountController,
  trusted: (event: unknown) => boolean,
  beforeAction?: (action: BillingRequestAction) => void,
) {
  return async (event: unknown, input: unknown) => {
    if (!trusted(event)) throw new Error("ACCOUNT_AUTH_REQUIRED");
    if (!input || typeof input !== "object" || Array.isArray(input))
      throw new Error("ACCOUNT_REQUEST_INVALID");
    const value = input as Record<string, unknown>;
    if (
      Object.keys(value).some(
        (key) =>
          key !== "action" &&
          key !== "interval" &&
          key !== "tier" &&
          key !== "code" &&
          key !== "seats" &&
          key !== "founding",
      )
    )
      throw new Error("ACCOUNT_REQUEST_INVALID");
    if (!BILLING_ACTIONS.includes(value.action as BillingRequestAction))
      throw new Error("ACCOUNT_REQUEST_INVALID");
    // Only checkout carries an interval and tier; V1 is monthly-only.
    const checkout = value.action === "checkout";
    const upgrade = value.action === "upgrade";
    if (
      checkout
        ? value.interval !== "month" && value.interval !== "year"
        : value.interval !== undefined
    )
      throw new Error("ACCOUNT_REQUEST_INVALID");
    // Seats accompany only a Business checkout, as a whole number; main and the server re-check the range.
    if (checkout && value.tier === "business") {
      if (typeof value.seats !== "number" || !Number.isSafeInteger(value.seats))
        throw new Error("ACCOUNT_REQUEST_INVALID");
    } else if (value.seats !== undefined) throw new Error("ACCOUNT_REQUEST_INVALID");
    if (billingTierRejected(value.action, value.tier)) throw new Error("ACCOUNT_REQUEST_INVALID");
    // An upgrade must name a server-owned target tier.
    if (upgrade && value.tier === undefined) throw new Error("ACCOUNT_REQUEST_INVALID");
    // Only a redemption carries a code; the renderer never chooses its meaning.
    if (value.action === "redeem") {
      if (typeof value.code !== "string" || !REFERRAL_CODE.test(value.code))
        throw new Error("ACCOUNT_REQUEST_INVALID");
    } else if (value.code !== undefined) throw new Error("ACCOUNT_REQUEST_INVALID");
    if (billingFoundingInvalid(value.action, value.interval, value.tier, value.founding))
      throw new Error("ACCOUNT_REQUEST_INVALID");
    beforeAction?.(value.action as BillingRequestAction);
    return controller.billing(
      value.action as BillingRequestAction,
      value.interval,
      value.tier as BillingRequestTier | undefined,
      value.code,
      value.seats,
      value.founding,
    );
  };
}
