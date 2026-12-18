import { useCallback, useEffect, useRef, useState } from "react";
import type { AccountBridge, BillingCode } from "@/desktop/host";
import { getAccountBridge } from "@/features/account-billing/account";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  BILLING_DETAIL_CODES,
  currentTierFromBilling,
  publicBillingStatus,
  type PublicBillingStatus,
  type PublicReferral,
  type PublicUpgrade,
} from "./billing-status";
import type { HeldTierId, PaidTierId } from "./plans";

/**
 * What the web and desktop billing bridges accept: a self-serve plan or per-seat Business. No app
 * surface starts a Business checkout (owner, 2026-11-29: new buyers contact support).
 */
export type CheckoutTierId = PaidTierId | "business";
/** The billing term chosen on the plan screen. Store builds are always monthly. */
export type BillingTerm = "month" | "year";
export interface CheckoutOptions {
  readonly interval?: BillingTerm;
  /** The card showed the founding price; the server must charge it or refuse. */
  readonly founding?: true;
  /** Whole seats, only for Business. */
  readonly seats?: number;
}
import { BILLING_SUPPORT_EMAIL } from "./support";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { areInAppSubscriptionsEnabled } from "./availability";

const ERROR_MESSAGES: Record<string, string> = {
  BILLING_SETUP_REQUIRED:
    "This plan's price is not set up correctly yet, so checkout is paused. Nothing has been charged.",
  BILLING_HOST_REQUIRED: "Connect a computer to your account before starting an upgrade.",
  BILLING_UNAVAILABLE: "Amble billing could not be reached. Check your connection and try again.",
  BILLING_BUSY: "Billing is already processing a change. Try again shortly.",
  BILLING_MANAGE_EXISTING:
    "A checkout or subscription already exists. Refresh your billing status and try again.",
  BILLING_REQUEST_INVALID: "That choice is not valid. Check the billing term and try again.",
  BILLING_TIER_UNAVAILABLE:
    "That plan or billing term is not for sale right now. Nothing has been charged.",
  BILLING_ALREADY_SUBSCRIBED:
    "You already have an active subscription for this plan. Manage your existing subscription instead.",
  BILLING_FOUNDING_UNAVAILABLE:
    "The founding price is no longer available. Check the price and try again.",
  BILLING_DOWNGRADE_NOT_ALLOWED:
    "Available when your current paid period ends. You cannot switch to a lower plan while the current plan is still active.",
  BILLING_CLOUD_INCLUDED:
    "Amble Cloud is already included in your Amble Pro plan, so there is nothing to buy.",
  REFERRAL_INVALID: "That referral code was not recognized. Check it and try again.",
  REFERRAL_SELF: "You cannot redeem your own referral code.",
  REFERRAL_ALREADY_REDEEMED:
    "You have already redeemed a referral code. One code applies per account.",
  REFERRAL_NOT_ELIGIBLE:
    "Referral codes apply to a first paid subscription, so this account is not eligible.",
  ACCOUNT_AUTH_REQUIRED: "Sign in again to start an upgrade.",
  ACCOUNT_SUSPENDED: "This account is suspended. Contact support.",
  ACCOUNT_SERVER_CONFLICT:
    "This account is signed in on another server. Sign out there first, then try again.",
  ACCOUNT_UNAVAILABLE: "Could not verify your account. Check your connection and try again.",
};
export const CHECKOUT_UNAVAILABLE =
  "Upgrades are unavailable on this platform. Open Amble on your computer to upgrade.";
export const STORE_PURCHASES_UNAVAILABLE = "Purchases are unavailable in this edition.";

/**
 * Cancellation is a period-end change: the paid term is kept, nothing is cut
 * off early, and cancelling never refunds the current payment. A refund is a
 * request to support, so the address comes from one constant.
 */
export const CANCEL_NO_REFUND_COPY = `Cancelling stops renewal at the end of your current paid period, and you keep access until then. Cancelling does not refund your current payment. To request a refund, email ${BILLING_SUPPORT_EMAIL}.`;
export const BILLING_HELP_COPY = `Questions about billing or refunds? Email ${BILLING_SUPPORT_EMAIL}.`;

/**
 * Why every upgrade is gated on sign-in. The membership is stored on the
 * account, not the device, so it follows the user's hosts and devices.
 */
export const SIGN_IN_REASON =
  "Your membership attaches to an account, so it works across your hosts and devices. Sign in to start an upgrade.";

/**
 * The user-facing text for a billing refusal. A detail-bearing code prefers the
 * server-authored message (it names the date the change becomes possible) and
 * falls back to the typed copy when the server sent none. Every other code uses
 * its fixed client message so an unexpected reply cannot replace it.
 */
export function messageFor(code: string | null, detail?: string | null): string {
  if (
    code &&
    typeof detail === "string" &&
    detail.length > 0 &&
    detail.length <= 300 &&
    BILLING_DETAIL_CODES.has(code)
  )
    return detail;
  return (
    (code && ERROR_MESSAGES[code]) ||
    "Upgrades are unavailable right now. Nothing has been charged."
  );
}

/** True only while the account still holds a legacy, separately billed Amble Cloud add-on. */
function holdsCloudAddon(status: PublicBillingStatus | null): boolean {
  return status?.cloud?.source === "addon";
}

export interface UpgradeController {
  readonly bridge: AccountBridge | undefined;
  /** False until the account status has resolved once. */
  readonly known: boolean;
  readonly connected: boolean;
  readonly available: boolean;
  readonly status: PublicBillingStatus | null;
  readonly currentTier: HeldTierId | "free" | null;
  /** True when the server has recorded a period-end cancellation. */
  readonly cancelAtPeriodEnd: boolean;
  /** ISO instant access stops, or null when the server cannot report one. */
  readonly paidUntil: string | null;
  /** The server-owned Premium -> Pro credit quote, or null when it does not apply. */
  readonly upgradeQuote: PublicUpgrade | null;
  /** The caller's referral code and count-only progress, or null until loaded. */
  readonly referral: PublicReferral | null;
  /** True while a referral code is being redeemed. */
  readonly referralBusy: boolean;
  readonly error: string | null;
  /**
   * The refusal code behind `error`, or null for a locally produced message
   * (signed out, platform without billing). Lets a surface route on the reason:
   * an `ACCOUNT_AUTH_REQUIRED` refusal is a stale session, not a missing plan.
   */
  readonly errorCode: BillingCode | null;
  readonly busy: CheckoutTierId | null;
  /** True while the billing portal is opening for a cancellation. */
  readonly managing: boolean;
  clearError(): void;
  checkout(tier: CheckoutTierId, options?: CheckoutOptions): Promise<PublicBillingStatus | null>;
  /** Open the billing portal to change a term or seat count, or to review the subscription. */
  managePlan(): Promise<PublicBillingStatus | null>;
  /** Open the billing portal for a legacy Amble Cloud add-on (cancel or review). There is no purchase path. */
  manageCloud(): Promise<PublicBillingStatus | null>;
  upgrade(tier: PaidTierId): Promise<PublicBillingStatus | null>;
  cancel(): Promise<PublicBillingStatus | null>;
  /** Redeem a friend's code. Returns true when the server accepted it. */
  redeem(code: string): Promise<boolean>;
}

/**
 * A displayed refusal. `code` is present only when the host or the server named
 * one; the local gates (signed out, no billing bridge on this platform) carry
 * their own message and no code.
 */
interface UpgradeRefusal {
  readonly code: BillingCode | null;
  readonly text: string;
}

/**
 * One account + billing reader for every upgrade surface. `checkout` reaches
 * the existing account bridge billing action; it refuses while signed out so a
 * purchase can never start without an account, independent of the UI gate.
 */
export function useUpgrade(bridgeArg?: AccountBridge): UpgradeController {
  const bridge = useRef(bridgeArg ?? getAccountBridge()).current;
  // A hidden retained membership panel keeps its state but must not keep polling. Explicit
  // checkout/upgrade/cancel operations are user-triggered and are never paused here.
  const retainedPanelActive = useRetainedPanelActive();
  const [known, setKnown] = useState(false);
  const [connected, setConnected] = useState(false);
  const [status, setStatus] = useState<PublicBillingStatus | null>(null);
  const [refusal, setRefusal] = useState<UpgradeRefusal | null>(null);
  const error = refusal?.text ?? null;
  const errorCode = refusal?.code ?? null;
  const [busy, setBusy] = useState<CheckoutTierId | null>(null);
  const [managing, setManaging] = useState(false);
  const [referralBusy, setReferralBusy] = useState(false);
  const attempt = useRef(0);
  const billingAvailable = typeof bridge?.billing === "function";
  const storeEdition = isMacAppStoreDesktop();
  const available = billingAvailable && !storeEdition && areInAppSubscriptionsEnabled();
  let checkoutUnavailable = storeEdition ? STORE_PURCHASES_UNAVAILABLE : CHECKOUT_UNAVAILABLE;
  if (!areInAppSubscriptionsEnabled())
    checkoutUnavailable = "Account changes are unavailable on this device.";
  const clearError = useCallback(() => setRefusal(null), []);
  /**
   * Only the referral actions carry the referral block, so a status poll or a
   * checkout reply would otherwise clear it. Keep the last verified progress
   * until a reply carries a newer one; the amount and counts stay server-owned.
   */
  const applyStatus = useCallback((next: PublicBillingStatus) => {
    setStatus((current) =>
      next.referral ? next : { ...next, referral: current?.referral ?? null },
    );
  }, []);
  const refuse = useCallback(
    (code: BillingCode | null, text: string) => setRefusal({ code, text }),
    [],
  );

  useEffect(() => {
    if (!bridge) {
      setKnown(true);
      setConnected(false);
      return;
    }
    if (!retainedPanelActive) return;
    let disposed = false;
    const read = async () => {
      try {
        const next = await bridge.request({ action: "status" });
        if (!disposed) {
          setConnected(next.phase === "connected");
          setKnown(true);
        }
      } catch {
        if (!disposed) {
          setConnected(false);
          setKnown(true);
        }
      }
    };
    void read();
    const timer = setInterval(() => void read(), 5000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [bridge, retainedPanelActive]);

  useEffect(() => {
    if (!billingAvailable || !connected || !retainedPanelActive) return;
    let disposed = false;
    const read = async () => {
      try {
        const next = publicBillingStatus(await bridge!.billing!({ action: "status" }));
        if (!disposed) {
          applyStatus(next);
          if (next.code) refuse(next.code, messageFor(next.code, next.message));
          else
            // A healthy reply means the session behind a stale auth refusal is
            // live again, so the sign-in route retires with it. Other refusals
            // stay until the user acts.
            setRefusal((current) => (current?.code === "ACCOUNT_AUTH_REQUIRED" ? null : current));
        }
      } catch {
        if (!disposed) refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
      }
    };
    void read();
    const timer = setInterval(() => void read(), 30_000);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [applyStatus, billingAvailable, connected, bridge, refuse, retainedPanelActive]);

  // The plan cards only need status; the referral panel costs one extra read on
  // mount. A failure keeps it in its honest unavailable state, and the next mount
  // retries, so a transient error is never shown as an empty code.
  useEffect(() => {
    if (!available || !connected || !retainedPanelActive) return;
    let disposed = false;
    const read = async () => {
      try {
        const next = publicBillingStatus(await bridge!.billing!({ action: "referral" }));
        if (!disposed) applyStatus(next);
      } catch {
        /* Keep the current status; the panel reports its own unavailable state. */
      }
    };
    void read();
    return () => {
      disposed = true;
    };
  }, [applyStatus, available, connected, bridge, retainedPanelActive]);

  const checkout = useCallback(
    async (
      tier: CheckoutTierId,
      options: CheckoutOptions = {},
    ): Promise<PublicBillingStatus | null> => {
      if (!connected) {
        refuse(null, SIGN_IN_REASON);
        return null;
      }
      if (!available || !bridge?.billing) {
        refuse(null, checkoutUnavailable);
        return null;
      }
      const currentAttempt = ++attempt.current;
      setBusy(tier);
      setRefusal(null);
      try {
        const result = publicBillingStatus(
          await bridge.billing({
            action: "checkout",
            interval: options.interval ?? "month",
            tier,
            ...(options.founding ? { founding: true as const } : {}),
            // Seats exist only on a Business checkout; the server rejects them elsewhere.
            ...(tier === "business" && options.seats !== undefined ? { seats: options.seats } : {}),
          }),
        );
        if (currentAttempt !== attempt.current) return null;
        applyStatus(result);
        if (result.code) refuse(result.code, messageFor(result.code, result.message));
        if (result.code === "BILLING_FOUNDING_UNAVAILABLE") {
          // The shown price is gone: read the status again so the card shows what is charged.
          const next = publicBillingStatus(await bridge.billing({ action: "status" }));
          if (currentAttempt === attempt.current && !next.code) applyStatus(next);
        }
        return result;
      } catch {
        if (currentAttempt === attempt.current)
          refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
        return null;
      } finally {
        if (currentAttempt === attempt.current) setBusy(null);
      }
    },
    [applyStatus, available, bridge, checkoutUnavailable, connected, refuse],
  );

  /**
   * The in-place upgrade. The server computes the unused-Premium credit and applies
   * it to a fresh Pro month; the client only names the target tier, so it can
   * neither choose nor inflate the credit.
   */
  const upgrade = useCallback(
    async (tier: PaidTierId): Promise<PublicBillingStatus | null> => {
      if (!connected) {
        refuse(null, SIGN_IN_REASON);
        return null;
      }
      if (!available || !bridge?.billing) {
        refuse(null, checkoutUnavailable);
        return null;
      }
      const currentAttempt = ++attempt.current;
      setBusy(tier);
      setRefusal(null);
      try {
        const result = publicBillingStatus(await bridge.billing({ action: "upgrade", tier }));
        if (currentAttempt !== attempt.current) return null;
        applyStatus(result);
        if (result.code) refuse(result.code, messageFor(result.code, result.message));
        return result;
      } catch {
        if (currentAttempt === attempt.current)
          refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
        return null;
      } finally {
        if (currentAttempt === attempt.current) setBusy(null);
      }
    },
    [applyStatus, available, bridge, checkoutUnavailable, connected, refuse],
  );

  const currentTier = currentTierFromBilling(status);
  const cancel = useCallback(async (): Promise<PublicBillingStatus | null> => {
    if (!connected) {
      refuse(null, SIGN_IN_REASON);
      return null;
    }
    if (!available || !bridge?.billing) {
      refuse(null, checkoutUnavailable);
      return null;
    }
    // Cancellation only applies to an actual paid subscription. The UI hides the
    // action otherwise, and this refuses a stale call the same way.
    if (currentTier === null || currentTier === "free") return null;
    const currentAttempt = ++attempt.current;
    setManaging(true);
    setRefusal(null);
    try {
      // Cancellation retains the ordinary portal and preserves the paid period without a refund.
      const result = publicBillingStatus(await bridge.billing({ action: "portal" }));
      if (currentAttempt !== attempt.current) return null;
      applyStatus(result);
      if (result.code) refuse(result.code, messageFor(result.code, result.message));
      return result;
    } catch {
      if (currentAttempt === attempt.current)
        refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
      return null;
    } finally {
      if (currentAttempt === attempt.current) setManaging(false);
    }
  }, [applyStatus, available, bridge, checkoutUnavailable, connected, currentTier, refuse]);

  const managePlan = useCallback(async (): Promise<PublicBillingStatus | null> => {
    if (!connected) {
      refuse(null, SIGN_IN_REASON);
      return null;
    }
    if (!available || !bridge?.billing) {
      refuse(null, checkoutUnavailable);
      return null;
    }
    // A lapsed plan keeps its invoices and its card, so a Stripe customer is enough.
    if ((currentTier === null || currentTier === "free") && !status?.hasCustomer) return null;
    const currentAttempt = ++attempt.current;
    setManaging(true);
    setRefusal(null);
    try {
      const result = publicBillingStatus(await bridge.billing({ action: "portal" }));
      if (currentAttempt !== attempt.current) return null;
      applyStatus(result);
      if (result.code) refuse(result.code, messageFor(result.code, result.message));
      return result;
    } catch {
      if (currentAttempt === attempt.current)
        refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
      return null;
    } finally {
      if (currentAttempt === attempt.current) setManaging(false);
    }
  }, [
    applyStatus,
    available,
    bridge,
    checkoutUnavailable,
    connected,
    currentTier,
    refuse,
    status?.hasCustomer,
  ]);

  const cloudAddonHeld = holdsCloudAddon(status);
  const manageCloud = useCallback(async (): Promise<PublicBillingStatus | null> => {
    if (!connected) {
      refuse(null, SIGN_IN_REASON);
      return null;
    }
    if (!available || !bridge?.billing) {
      refuse(null, checkoutUnavailable);
      return null;
    }
    // Only a legacy add-on has a subscription to manage here; a stale call is refused the same way.
    if (!cloudAddonHeld) return null;
    const currentAttempt = ++attempt.current;
    setManaging(true);
    setRefusal(null);
    try {
      const result = publicBillingStatus(await bridge.billing({ action: "portal" }));
      if (currentAttempt !== attempt.current) return null;
      applyStatus(result);
      if (result.code) refuse(result.code, messageFor(result.code, result.message));
      return result;
    } catch {
      if (currentAttempt === attempt.current)
        refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
      return null;
    } finally {
      if (currentAttempt === attempt.current) setManaging(false);
    }
  }, [applyStatus, available, bridge, checkoutUnavailable, cloudAddonHeld, connected, refuse]);

  /**
   * Redeem a friend's code. The server owns eligibility, normalization and the
   * one-code-per-account rule; the reply carries the refreshed referral progress.
   */
  const redeem = useCallback(
    async (code: string): Promise<boolean> => {
      if (!connected) {
        refuse(null, SIGN_IN_REASON);
        return false;
      }
      if (!available || !bridge?.billing) {
        refuse(null, checkoutUnavailable);
        return false;
      }
      const currentAttempt = ++attempt.current;
      setReferralBusy(true);
      setRefusal(null);
      try {
        const result = publicBillingStatus(await bridge.billing({ action: "redeem", code }));
        if (currentAttempt !== attempt.current) return false;
        applyStatus(result);
        if (result.code) {
          refuse(result.code, messageFor(result.code, result.message));
          return false;
        }
        return result.referral !== null;
      } catch {
        if (currentAttempt === attempt.current)
          refuse("BILLING_UNAVAILABLE", messageFor("BILLING_UNAVAILABLE"));
        return false;
      } finally {
        if (currentAttempt === attempt.current) setReferralBusy(false);
      }
    },
    [applyStatus, available, bridge, checkoutUnavailable, connected, refuse],
  );

  return {
    bridge,
    known,
    connected,
    available,
    status,
    currentTier,
    cancelAtPeriodEnd: status?.cancelAtPeriodEnd === true,
    paidUntil: status?.paidUntil ?? null,
    upgradeQuote: status?.upgrade ?? null,
    referral: status?.referral ?? null,
    referralBusy,
    error,
    errorCode,
    busy,
    managing,
    clearError,
    checkout,
    managePlan,
    manageCloud,
    upgrade,
    cancel,
    redeem,
  };
}
