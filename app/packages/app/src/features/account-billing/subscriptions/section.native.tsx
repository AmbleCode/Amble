import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useRetainedPanelActive } from "@/components/retained-panel";
import {
  getAccountBridge,
  getAccountAccessToken,
  accountServiceConfiguration,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
  subscribeAccountSession,
} from "@/features/account-billing/account";
import { SubscriptionController, type PurchaseBackend, type SubscriptionState } from "./controller";
import { readSubscriptionStatus, statusFailureCode } from "./status-read";
import { createNativeStore, openStoreSubscriptions } from "./native-store";
import { SubscriptionPolicy } from "./policy.native";
import { nativeSubscriptionTermsUrl } from "./store-policy";
import { purchaseTiming } from "./purchase-timing";
import { formatBillingDate } from "./billing-status";
import {
  ENTITLEMENT_LOADING,
  ENTITLEMENT_UNAVAILABLE,
  entitlementViewFromReply,
  firstPurchasableTier,
  offerLabel,
  parseEntitlement,
  planOffer,
  type EntitlementView,
  type PlanOffer,
  type ServerEntitlement,
} from "./native-entitlement";
import {
  sharedPlanFeatures,
  HOSTED_USAGE_NOTE,
  UPGRADE_PLANS,
  type PaidTierId,
  type PlanFeature,
  type UpgradePlan,
} from "./plans";

interface Catalog {
  catalog: {
    apple: string;
    appleAi: string;
    google: string | null;
    googleAi: string | null;
    googleBasePlanId: string | null;
    googleAiBasePlanId: string | null;
    termsUrl: string;
    privacyUrl: string;
  };
}

interface NativeCheckout {
  controller: SubscriptionController;
  tier: PaidTierId;
  catalog: Catalog["catalog"];
  attempt: number;
  price: string | null;
}

const UNTRUSTED_STATUS_CODES = new Set([
  "STORE_UNVERIFIED",
  "STORE_RESPONSE_INVALID",
  "STORE_SCOPE_MISMATCH",
]);

function currentCheckout(
  checkout: NativeCheckout | null,
  tier: PaidTierId,
  catalog: Catalog["catalog"],
  attempt: number,
) {
  if (checkout?.tier !== tier || checkout.catalog !== catalog || checkout.attempt !== attempt)
    return null;
  return checkout;
}

function nativeCheckoutLabel(price: string | null, upgrading: boolean, unavailable: boolean) {
  if (price) return `${upgrading ? "Upgrade" : "Subscribe"} — ${price} / month`;
  if (unavailable) return "Subscription unavailable";
  return "Loading price…";
}

function checkoutBlocked(
  controller: SubscriptionController | null,
  price: string | null,
  busy: boolean,
  state: SubscriptionState,
  code: string | null,
) {
  return (
    !controller ||
    !price ||
    busy ||
    state === "failed" ||
    (state === "status-unavailable" && UNTRUSTED_STATUS_CODES.has(code ?? ""))
  );
}

const NATIVE_STORE = Platform.OS === "android" ? "google" : "apple";
const PAID_TIERS: readonly PaidTierId[] = UPGRADE_PLANS.map((plan) => plan.tier);

/**
 * The last catalog and plan this process read for one account. It lets the card paint
 * immediately on a revisit while the server is asked again; the plan it carries is only a
 * label until the fresh read lands, and never offers a purchase. Cleared on sign-out.
 */
let lastKnown: {
  accountId: string;
  catalog: Catalog["catalog"];
  entitlement: ServerEntitlement | null;
} | null = null;
/** Drop the remembered catalog and plan (sign-out, account change). */
export const forgetLastKnown = () => {
  lastKnown = null;
};
const sameCatalog = (left: Catalog["catalog"], right: Catalog["catalog"]) =>
  JSON.stringify(left) === JSON.stringify(right);

/** Failure codes a native purchase can carry, with copy that names the next action. */
const NATIVE_ERROR_MESSAGES: Record<string, string> = {
  STORE_ACCOUNT_NOT_READY:
    "Finish setting up this Amble account on a computer, then refresh before subscribing.",
  STORE_MANAGE_EXISTING:
    "This account already has an active subscription for another payment source. Manage the existing subscription instead.",
  STORE_PURCHASE_MISMATCH:
    "This purchase doesn’t match this Amble account or subscription. Sign in to the Amble account used for the purchase, then restore it.",
  STORE_ALREADY_SUBSCRIBED:
    "This account already has that plan. No purchase was made. Use Manage to change or cancel it.",
  STORE_DOWNGRADE_NOT_ALLOWED:
    "This account already has a higher plan. No purchase was made. Use Manage to change it at renewal.",
  STORE_UPGRADE_UNSUPPORTED:
    "Upgrade this plan in the store, where the subscription was bought. No purchase was made.",
  STORE_ENTITLEMENT_UNAVAILABLE:
    "We couldn’t check this account’s plan, so no purchase was started. Refresh and try again.",
};
/** Refusals that mean the card’s view of the plan is out of date: read the plan again. */
const PLAN_CHANGED_CODES = new Set([
  "STORE_ALREADY_SUBSCRIBED",
  "STORE_DOWNGRADE_NOT_ALLOWED",
  "STORE_UPGRADE_UNSUPPORTED",
  "STORE_MANAGE_EXISTING",
]);
const messages: Record<SubscriptionState, string> = {
  checking: "Checking subscription status…",
  "status-unavailable": "Subscription status is unavailable. Retry to check again.",
  ready: "Your subscription applies to your Amble account.",
  processing: "Opening your device’s store. Confirm the purchase in its payment sheet.",
  pending: "Payment is pending store approval. Your plan activates after verification.",
  verifying: "Verifying your purchase…",
  active: "Your subscription is active for this account.",
  ending: "Your plan is active until the end of the paid period. Renewal is cancelled.",
  expired: "This subscription is no longer active.",
  cancelled: "Purchase cancelled.",
  failed:
    "We couldn’t confirm the subscription. Refresh or restore purchases before trying to buy again.",
};

function readFailureMessageKey(code: string | null) {
  if (code?.startsWith("STORE_APPLE_") && code.includes("_LOOKUP_"))
    return "mobileSubscriptionRead.appleUnavailable";
  if (code === "STORE_STATUS_FAILED" || code === "ACCOUNT_REQUEST_FAILED")
    return "mobileSubscriptionRead.unreachable";
  return "mobileSubscriptionRead.unavailable";
}

/**
 * Section-level explanation, shown through the header's info tooltip. Every
 * claim is drawn from `plan-facts.json`.
 */
const SECTION_INFO =
  "Subscriptions raise the limits on your Amble account so it can reach further. Your membership follows your account, not the device.";

/** One-line value framing under the section heading. */
const INTRO =
  "A subscription raises what your Amble account can do — more concurrent clients per host, remote live app previews, and a larger daily voice allowance.";

const SHARED_HEADING = "Included on every plan";

/** Store names for the direct manage/cancel route; renewal is only changed in the store. */
const STORE_NAME = Platform.OS === "android" ? "Google Play" : "the App Store";
const MANAGE_UNAVAILABLE =
  Platform.OS === "android"
    ? "Couldn’t open Google Play. Open Google Play, then Profile › Payments & subscriptions › Subscriptions to manage or cancel."
    : "Couldn’t open the App Store. Open Settings, then your name › Subscriptions to manage or cancel.";

const SIGNED_OUT_NOTE =
  "Plans apply to your Amble account and bill monthly through your device’s app store. Sign in to view or update your subscription.";

async function call(accountId: string, generation: number, input: Record<string, unknown>) {
  const timing = input.action === "prepare" ? purchaseTiming() : () => {};
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("STORE_STATUS_FAILED"));
    }, 30000);
  });
  try {
    return await Promise.race([
      deadline,
      authorizedCall(accountId, generation, input, controller.signal, timing),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}

async function authorizedCall(
  accountId: string,
  generation: number,
  input: Record<string, unknown>,
  signal: AbortSignal,
  timing: ReturnType<typeof purchaseTiming>,
) {
  const config = accountServiceConfiguration();
  // Native bridge status awaits session restoration/refresh. Read the token only after
  // that readiness boundary, so an early null token cannot race a restored account.
  const account = await getAccountBridge()?.request({ action: "status" });
  timing("account-ready");
  if (signal.aborted) throw new Error("STORE_STATUS_FAILED");
  const token = await getAccountAccessToken();
  timing("access-token");
  if (signal.aborted) throw new Error("STORE_STATUS_FAILED");
  if (!config || account?.userId !== accountId) throw new Error("ACCOUNT_AUTH_REQUIRED");
  if (!token || !isAccountSessionCurrent(accountId, generation))
    throw new Error("ACCOUNT_AUTH_REQUIRED");
  const response = await fetch(`${config.url}/functions/v1/amble-mobile-subscriptions`, {
    method: "POST",
    headers: {
      apikey: config.key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
    signal,
  });
  if (!response.ok) {
    // Keep only a bounded, typed server code so the UI can name the refusal.
    let code = response.status >= 500 ? "STORE_STATUS_FAILED" : "STORE_REQUEST_FAILED";
    try {
      const body = (await response.json()) as { code?: unknown };
      if (typeof body?.code === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(body.code))
        code = body.code;
    } catch {
      /* A non-JSON error stays the generic code. */
    }
    const failure = new Error(code) as Error & { code: string };
    failure.code = code;
    throw failure;
  }
  const result: unknown = await response.json();
  if (signal.aborted) throw new Error("STORE_STATUS_FAILED");
  if (!isAccountSessionCurrent(accountId, generation)) throw new Error("ACCOUNT_AUTH_REQUIRED");
  timing("prepare-response");
  return result;
}

export function SubscriptionSection({
  onSignIn,
  summary,
  onVerifiedStatus,
}: { onSignIn?: () => void; summary?: ReactNode; onVerifiedStatus?: () => void } = {}) {
  const { t } = useTranslation();
  const [known, setKnown] = useState(false);
  const [account, setAccount] = useState<{ id: string; generation: number } | null>(null);
  const [authReadFailed, setAuthReadFailed] = useState(false);
  const [authAttempt, setAuthAttempt] = useState(0);
  const retryAuth = useCallback(() => setAuthAttempt((value) => value + 1), []);
  // Background account polling pauses while a parent retained panel is hidden. Explicit
  // purchase/restore/verification operations live in the mounted AccountSubscription and
  // are never cancelled by a presentation change.
  const retainedPanelActive = useRetainedPanelActive();
  useEffect(() => {
    if (!retainedPanelActive) return;
    let disposed = false;
    let revision = 0;
    const abort = new AbortController();
    const read = async () => {
      const requested = ++revision;
      try {
        const result = await readSubscriptionStatus(
          async () => getAccountBridge()?.request({ action: "status" }),
          abort.signal,
          () => !disposed && requested === revision,
        );
        if (!disposed && requested === revision) {
          setAuthReadFailed(false);
          if (result?.phase === "signing-in") return;
          const next =
            result?.phase === "connected" && result.userId
              ? { id: result.userId, generation: getAccountSessionGeneration() }
              : null;
          if (!next) forgetLastKnown();
          setAccount((previous) =>
            previous?.id === next?.id && previous?.generation === next?.generation
              ? previous
              : next,
          );
          setKnown(true);
        }
      } catch {
        if (!disposed && requested === revision) {
          setAuthReadFailed(true);
          setKnown(true);
        }
      }
    };
    void read();
    const stop = subscribeAccountSession(() => void read());
    const timer = setInterval(() => void read(), 5000);
    return () => {
      disposed = true;
      abort.abort();
      stop();
      clearInterval(timer);
    };
  }, [retainedPanelActive, authAttempt]);
  // The plans are static copy, so paint the section at once instead of an empty "checking"
  // state while the account read completes. Purchase stays unavailable until it does.
  if (!known)
    return (
      <SettingsSection title="Subscriptions" info={SECTION_INFO} testID="account-subscriptions">
        <View style={styles.card}>
          {summary}
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {t("mobileSubscriptionRead.checking")}
          </Text>
          <Text style={styles.intro}>{INTRO}</Text>
          <SharedCapabilities />
          {UPGRADE_PLANS.map((plan) => (
            <PlanCard key={plan.tier} plan={plan} priceStatus="Loading price…" />
          ))}
        </View>
      </SettingsSection>
    );
  if (authReadFailed && !account)
    return (
      <SettingsSection title="Subscriptions">
        <Text style={styles.text}>{t("mobileSubscriptionRead.unreachable")}</Text>
        <Button onPress={retryAuth}>{t("mobileSubscriptionRead.retry")}</Button>
      </SettingsSection>
    );
  // The store purchase needs an account, so a signed-out card shows the plans and the
  // sign-in route instead of vanishing.
  return account ? (
    <AccountSubscription
      key={`${account.id}:${account.generation}`}
      accountId={account.id}
      generation={account.generation}
      summary={summary}
      onVerifiedStatus={onVerifiedStatus}
    />
  ) : (
    <SignedOutSubscription onSignIn={onSignIn} summary={summary} />
  );
}

function SignedOutSubscription({
  onSignIn,
  summary,
}: {
  onSignIn?: () => void;
  summary?: ReactNode;
}) {
  return (
    <SettingsSection title="Subscriptions" info={SECTION_INFO} testID="account-subscriptions">
      <View style={styles.card}>
        {summary}
        <Text style={styles.intro}>{INTRO}</Text>
        <SharedCapabilities />
        {UPGRADE_PLANS.map((plan) => (
          <PlanCard key={plan.tier} plan={plan} />
        ))}
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {SIGNED_OUT_NOTE}
        </Text>
        {onSignIn ? <Button onPress={onSignIn}>Sign in to subscribe</Button> : null}
      </View>
    </SettingsSection>
  );
}

/**
 * One plan rendered as a card: name, headline, price when the store has
 * supplied it, the concrete per-tier capabilities, and an optional action.
 * Feature lines come from `planFeatures`, so the numbers are never typed here.
 */
function PlanCard({
  plan,
  price,
  priceStatus,
  footer,
}: {
  plan: UpgradePlan;
  price?: string | null;
  priceStatus?: string;
  footer?: ReactNode;
}) {
  return (
    <View
      style={[styles.plan, plan.recommended ? styles.planRecommended : null]}
      testID={`account-subscription-plan-${plan.tier}`}
    >
      <View style={styles.planHeader}>
        <Text style={styles.planName}>{plan.name}</Text>
        {plan.recommended ? <StatusBadge label="Recommended" /> : null}
      </View>
      <Text style={styles.planHeadline}>{plan.headline}</Text>
      {price ? <Text style={styles.planPrice}>{price}</Text> : null}
      {priceStatus ? <Text style={styles.text}>{priceStatus}</Text> : null}
      {plan.lowerTierName ? (
        <Text style={styles.leadIn}>{`Everything in ${plan.lowerTierName}, and:`}</Text>
      ) : null}
      <View style={styles.features}>
        {plan.features.map((feature) => (
          <FeatureRow key={feature.label} feature={feature} />
        ))}
      </View>
      {footer}
    </View>
  );
}

/**
 * A scannable capability line. The marker is decorative and hidden from screen
 * readers; the label itself states whether the tier includes the capability, so
 * the distinction is never carried by glyph or colour alone.
 */
function FeatureRow({ feature }: { feature: PlanFeature }) {
  return (
    <View style={styles.featureRow}>
      <Text
        style={styles.featureMarker}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no"
      >
        {feature.included ? "✓" : "—"}
      </Text>
      <Text style={styles.featureLabel}>{feature.label}</Text>
    </View>
  );
}

/**
 * Capabilities both paid tiers carry, grounded in `plan-facts.json`. Framed as
 * baseline access rather than a paid upgrade, because every tier already has
 * them. Renders nothing if the facts do not support it.
 */
function SharedCapabilities() {
  const shared = sharedPlanFeatures();
  if (!shared.length) return null;
  return (
    <View style={styles.shared}>
      <Text style={styles.blockHeading}>{SHARED_HEADING}</Text>
      {shared.map((feature) => (
        <FeatureRow key={feature.label} feature={feature} />
      ))}
      <Text style={styles.text}>{HOSTED_USAGE_NOTE}</Text>
    </View>
  );
}

function AccountSubscription({
  accountId,
  generation,
  summary,
  onVerifiedStatus,
}: {
  accountId: string;
  generation: number;
  summary?: ReactNode;
  onVerifiedStatus?: () => void;
}) {
  const { t } = useTranslation();
  const cached = lastKnown?.accountId === accountId ? lastKnown : null;
  const [catalog, setCatalog] = useState<Catalog | null>(
    cached ? { catalog: cached.catalog } : null,
  );
  const [entitlement, setEntitlement] = useState<EntitlementView>(
    cached?.entitlement
      ? { status: "known", entitlement: cached.entitlement, fresh: false }
      : ENTITLEMENT_LOADING,
  );
  const hasCatalog = useRef(cached !== null);
  const [error, setError] = useState(false);
  const [lastCode, setLastCode] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  // Every account-scoped reply carries the server's current plan; a reply without the field
  // (an older service) leaves the view unchanged.
  const onReply = useCallback((reply: unknown) => {
    setEntitlement((previous) => entitlementViewFromReply(reply, previous));
  }, []);
  useEffect(() => {
    let disposed = false;
    const read = new AbortController();
    setError(false);
    void readSubscriptionStatus(
      () => call(accountId, generation, { action: "account" }),
      read.signal,
      () => !disposed && isAccountSessionCurrent(accountId, generation),
    )
      .then((raw) => {
        const value = raw as Catalog & { entitlement?: unknown };
        const needsGoogle = Platform.OS === "android";
        if (
          !value.catalog?.apple ||
          !value.catalog?.appleAi ||
          (needsGoogle && (!value.catalog?.google || !value.catalog?.googleAi))
        )
          throw new Error("STORE_RESPONSE_INVALID");
        if (disposed || !isAccountSessionCurrent(accountId, generation)) return undefined;
        setLastCode(null);
        hasCatalog.current = true;
        // Keep the same object when nothing changed so the store connection is not rebuilt.
        setCatalog((previous) =>
          previous && sameCatalog(previous.catalog, value.catalog)
            ? previous
            : { catalog: value.catalog },
        );
        // A catalog reply with no plan field is an older service: the plan is unknown, so no
        // purchase is offered.
        const parsed = parseEntitlement(value.entitlement);
        setEntitlement(
          parsed ? { status: "known", entitlement: parsed, fresh: true } : ENTITLEMENT_UNAVAILABLE,
        );
        lastKnown = { accountId, catalog: value.catalog, entitlement: parsed };
        return undefined;
      })
      .catch((failure: unknown) => {
        if (disposed || !isAccountSessionCurrent(accountId, generation)) return;
        setLastCode(statusFailureCode(failure));
        // A failed refresh keeps the last-known catalog on screen, but the plan can no longer
        // be trusted, so purchases stay off until a read succeeds.
        setEntitlement(ENTITLEMENT_UNAVAILABLE);
        if (!hasCatalog.current) setError(true);
      });
    return () => {
      disposed = true;
      read.abort();
    };
  }, [accountId, generation, attempt]);
  return (
    <SettingsSection title="Subscriptions" testID="account-subscriptions">
      <View style={styles.card}>
        {summary}
        {error ? (
          <>
            <Text style={styles.text}>{t(readFailureMessageKey(lastCode))}</Text>
            {lastCode ? <Text style={styles.text}>{lastCode}</Text> : null}
            <Button onPress={retry}>{t("mobileSubscriptionRead.retry")}</Button>
          </>
        ) : null}
        {!error && !catalog ? <Text style={styles.text}>Loading subscriptions…</Text> : null}
        {/* The plans are static copy, so they show while the catalog loads; nothing on them can
            start a purchase until the account's plan has been read. */}
        {!error && !catalog ? <LoadingPlans /> : null}
        {/* A paid subscriber can still reach the store while Amble's catalog is unavailable. */}
        {error || !catalog ? <ManageInStore emphasized={false} disabled={false} /> : null}
        {!error && catalog ? (
          <AccountPurchase
            accountId={accountId}
            generation={generation}
            catalog={catalog.catalog}
            entitlement={entitlement}
            onReply={onReply}
            onVerifiedStatus={onVerifiedStatus}
          />
        ) : null}
      </View>
    </SettingsSection>
  );
}

const shortDate = (value: number) => formatBillingDate(new Date(value).toISOString()) ?? "";

/**
 * What the server says this account holds decides which plans can be bought; the controller
 * phase, a local receipt or a cached value never does. Moves the selection off a plan that is
 * already held, and reads the plan again when a refusal shows the card was out of date.
 */
function useOfferGating({
  entitlement,
  tier,
  setTier,
  busy,
  state,
  errorCode,
  controller,
}: {
  entitlement: EntitlementView;
  tier: PaidTierId;
  setTier: (tier: PaidTierId) => void;
  busy: boolean;
  state: SubscriptionState;
  errorCode: string | null;
  controller: SubscriptionController | null;
}) {
  const selectedOffer = planOffer(entitlement, tier, NATIVE_STORE);
  const canBuy = selectedOffer.kind === "purchase";
  const upgrading = selectedOffer.kind === "purchase" && selectedOffer.action === "upgrade";
  const holdsPlan = entitlement.status === "known" && entitlement.entitlement.tier !== "free";
  const purchasableTier = firstPurchasableTier(entitlement, PAID_TIERS, NATIVE_STORE);
  useEffect(() => {
    if (!canBuy && purchasableTier && !busy) setTier(purchasableTier);
  }, [canBuy, purchasableTier, busy, setTier]);
  useEffect(() => {
    if (state === "failed" && errorCode && PLAN_CHANGED_CODES.has(errorCode))
      void controller?.refresh();
  }, [state, errorCode, controller]);
  return { canBuy, upgrading, holdsPlan };
}

function LoadingPlans() {
  const footer = useMemo(
    () => <Text style={styles.text}>{offerLabel({ kind: "checking" }, shortDate)}</Text>,
    [],
  );
  return UPGRADE_PLANS.map((plan) => (
    <PlanCard key={plan.tier} plan={plan} priceStatus="Loading price…" footer={footer} />
  ));
}

function nativeProductId(store: "apple" | "google", tier: PaidTierId, catalog: Catalog["catalog"]) {
  if (store === "apple") return tier === "ai" ? catalog.appleAi : catalog.apple;
  return (tier === "ai" ? catalog.googleAi : catalog.google) ?? "";
}

function NativePlanChoice({
  plan,
  selected,
  price,
  busy,
  offer,
  onTier,
  onBuy,
  checkoutDisabled,
  checkoutLabel,
}: {
  plan: (typeof UPGRADE_PLANS)[number];
  selected: boolean;
  price: string | null | undefined;
  busy: boolean;
  offer: PlanOffer;
  onTier: (tier: PaidTierId) => void;
  /** Pressing the already-selected plan continues to the store sheet rather than doing nothing. */
  onBuy: () => void;
  checkoutDisabled: boolean;
  checkoutLabel: string;
}) {
  const choose = useCallback(
    () => (selected ? onBuy() : onTier(plan.tier)),
    [selected, onBuy, onTier, plan.tier],
  );
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const purchasable = offer.kind === "purchase";
  const verb = offer.kind === "purchase" && offer.action === "upgrade" ? "Upgrade to" : "Choose";
  const label = offerLabel(offer, shortDate);
  const tier = plan.tier;
  const name = plan.name;
  const footer = useMemo(() => {
    if (purchasable)
      return (
        <Button
          variant={selected ? "default" : "outline"}
          disabled={busy || (selected && checkoutDisabled)}
          accessibilityState={accessibilityState}
          onPress={choose}
          testID={selected ? "account-subscription-buy" : undefined}
        >
          {selected ? checkoutLabel : `${verb} ${name}`}
        </Button>
      );
    if (!label) return null;
    return (
      <Text
        style={styles.text}
        accessibilityLiveRegion="polite"
        testID={`account-subscription-offer-${tier}`}
      >
        {label}
      </Text>
    );
  }, [
    purchasable,
    verb,
    label,
    selected,
    busy,
    checkoutDisabled,
    checkoutLabel,
    accessibilityState,
    choose,
    name,
    tier,
  ]);
  let priceStatus: string | undefined;
  if (price === undefined) priceStatus = "Loading price…";
  else if (price === null) priceStatus = "Price unavailable";
  return (
    <PlanCard
      plan={plan}
      price={price ? `${price} / month` : null}
      priceStatus={priceStatus}
      footer={footer}
    />
  );
}

function AccountPurchase({
  accountId,
  generation,
  catalog,
  entitlement,
  onReply,
  onVerifiedStatus,
}: {
  accountId: string;
  generation: number;
  catalog: Catalog["catalog"];
  entitlement: EntitlementView;
  onReply: (reply: unknown) => void;
  onVerifiedStatus?: () => void;
}) {
  const { t } = useTranslation();
  const active = useRetainedPanelActive();
  const wasActive = useRef(active);
  const [checkout, setCheckout] = useState<NativeCheckout | null>(null);
  const [planPrices, setPlanPrices] = useState<{
    catalog: Catalog["catalog"];
    attempt: number;
    values: Partial<Record<PaidTierId, string | null>>;
  } | null>(null);
  const [state, setState] = useState<SubscriptionState>("ready");
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [storeUnavailable, setStoreUnavailable] = useState(false);
  // Start on a plan the account can buy, so the controller is built once for the right
  // product instead of for a plan that is already held and then rebuilt.
  const [tier, setTier] = useState<PaidTierId>(
    () =>
      firstPurchasableTier(
        entitlement.status === "known" ? { ...entitlement, fresh: true } : entitlement,
        PAID_TIERS,
        NATIVE_STORE,
      ) ?? "premium",
  );
  const [storeAttempt, setStoreAttempt] = useState(0);
  // A newly selected card must not invoke the previous product's controller before
  // its replacement effect runs. Price and controller belong to the same checkout.
  const selectedCheckout = currentCheckout(checkout, tier, catalog, storeAttempt);
  const controller = selectedCheckout?.controller ?? null;
  const price = selectedCheckout?.price ?? null;
  const retryStore = useCallback(() => setStoreAttempt((value) => value + 1), []);
  const prepared = useRef(
    new Map<string, { at: number; promise: Promise<{ bindingId: string; productId: string }> }>(),
  );
  const prepareRef = useRef<
    | ((
        targetTier?: PaidTierId,
        notify?: boolean,
      ) => Promise<{ bindingId: string; productId: string }>)
    | null
  >(null);
  useEffect(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    let disposed = false;
    let current: SubscriptionController | undefined;
    setStoreUnavailable(false);
    try {
      const store = Platform.OS === "ios" ? "apple" : "google";
      const productId = nativeProductId(store, tier, catalog);
      const basePlan =
        (tier === "ai" ? catalog.googleAiBasePlanId : catalog.googleBasePlanId) ?? undefined;
      const request = async (
        action: string,
        proof?: string,
        targetTier: PaidTierId = tier,
        notify = true,
      ) => {
        const reply = await call(accountId, generation, {
          action,
          store,
          tier: targetTier,
          ...(proof ? { proof } : {}),
        });
        // The reply carries the plan the server now holds: keep the card's labels current.
        if (!disposed && notify && action !== "status") onReply(reply);
        return reply;
      };
      // Warm the server binding as soon as the account and plan are known, so tapping the
      // plan can open the store sheet without waiting for account readiness and the network.
      const prepare = (targetTier: PaidTierId = tier, notify = true) => {
        const key = `${accountId}:${generation}:${store}:${targetTier}`;
        const cached = prepared.current.get(key);
        if (cached && Date.now() - cached.at < 60000) return cached.promise;
        const promise = request("prepare", undefined, targetTier, notify) as Promise<{
          bindingId: string;
          productId: string;
        }>;
        const entry = { at: Date.now(), promise };
        prepared.current.set(key, entry);
        promise.catch(() => {
          if (prepared.current.get(key) === entry) prepared.current.delete(key);
        });
        return promise;
      };
      prepareRef.current = prepare;
      const backend: PurchaseBackend = {
        prepare,
        verify: (proof) => request("verify", proof) as ReturnType<PurchaseBackend["verify"]>,
        status: () => request("status") as ReturnType<PurchaseBackend["status"]>,
      };
      current = new SubscriptionController({
        store,
        productId,
        verifiedStatus: onVerifiedStatus,
        statusReceived: onReply,
        statusUnavailable: (code) => {
          // Malformed or unverified data withdraws offers. A transport/lookup error
          // does not erase a fresh account entitlement from the account read.
          if (UNTRUSTED_STATUS_CODES.has(code)) onReply({ entitlement: null });
        },
        productIds: [
          nativeProductId(store, "premium", catalog),
          nativeProductId(store, "ai", catalog),
        ],
        catalogProducts: UPGRADE_PLANS.map((plan) => ({
          id: nativeProductId(store, plan.tier, catalog),
          basePlan:
            (plan.tier === "ai" ? catalog.googleAiBasePlanId : catalog.googleBasePlanId) ??
            undefined,
        })),
        productLoaded: (id, localizedPrice) => {
          if (!disposed && isAccountSessionCurrent(accountId, generation)) {
            const plan = UPGRADE_PLANS.find(
              (candidate) => nativeProductId(store, candidate.tier, catalog) === id,
            );
            if (plan)
              setPlanPrices((prices) => ({
                catalog,
                attempt: storeAttempt,
                values: {
                  ...(prices?.catalog === catalog && prices.attempt === storeAttempt
                    ? prices.values
                    : {}),
                  [plan.tier]: localizedPrice,
                },
              }));
          }
        },
        basePlan,
        native: createNativeStore(Platform.OS, undefined, { refreshProducts: storeAttempt > 0 }),
        backend,
        isActive: () => !disposed && isAccountSessionCurrent(accountId, generation),
        changed: (value) => {
          if (!disposed) {
            setState(value);
            setErrorCode(current?.failureCode ?? null);
          }
        },
      });
      const instance = current;
      setCheckout({ controller: instance, tier, catalog, attempt: storeAttempt, price: null });
      void instance
        .start()
        .then((product) => {
          if (!disposed && isAccountSessionCurrent(accountId, generation) && product)
            setCheckout((previous) =>
              previous?.controller === instance ? { ...previous, price: product.price } : previous,
            );
          return undefined;
        })
        .catch(() => {
          if (!disposed && isAccountSessionCurrent(accountId, generation)) {
            setStoreUnavailable(true);
            setState("failed");
            setErrorCode(instance.failureCode);
          }
          // Store catalog availability does not determine an existing entitlement.
          // Status still verifies the account; missing prices keep checkout disabled.
          return instance.refresh();
        });
      // The account status read does not depend on the store connection or the product
      // lookup, so it starts now instead of after both finish.
      void instance.refresh();
    } catch {
      setPlanPrices({ catalog, attempt: storeAttempt, values: { premium: null, ai: null } });
      setState("failed");
    }
    return () => {
      disposed = true;
      prepareRef.current = null;
      current?.dispose();
    };
  }, [accountId, generation, catalog, tier, storeAttempt, onVerifiedStatus, onReply]);
  useEffect(() => {
    return subscribeAccountSession(() => {
      if (isAccountSessionCurrent(accountId, generation)) void controller?.refresh();
    });
  }, [accountId, generation, controller]);
  useEffect(() => {
    const resumed = active && !wasActive.current;
    wasActive.current = active;
    if (resumed) void controller?.refresh();
  }, [active, controller]);
  const busy = ["processing", "pending", "verifying"].includes(state);
  const { canBuy, upgrading, holdsPlan } = useOfferGating({
    entitlement,
    tier,
    setTier,
    busy,
    state,
    errorCode,
    controller,
  });
  useEffect(() => {
    if (!canBuy || !active) return;
    // Warm every purchasable plan so switching cards never waits on the binding round trip.
    for (const plan of UPGRADE_PLANS) {
      if (planOffer(entitlement, plan.tier, NATIVE_STORE).kind !== "purchase") continue;
      void prepareRef.current?.(plan.tier, false).catch(() => {});
    }
  }, [canBuy, active, entitlement, tier, accountId, generation, storeAttempt]);
  const checkoutDisabled = checkoutBlocked(controller, price, busy, state, errorCode);
  const checkoutLabel =
    state === "processing"
      ? Platform.OS === "ios"
        ? "Opening App Store…"
        : "Opening Google Play…"
      : nativeCheckoutLabel(price, upgrading, storeUnavailable || state === "failed");
  const buy = useCallback(() => {
    if (canBuy && !checkoutDisabled) void controller?.buy();
  }, [controller, canBuy, checkoutDisabled]);
  const restore = useCallback(() => void controller?.restore(), [controller]);
  const refresh = useCallback(() => void controller?.refresh(), [controller]);
  return (
    <>
      <Text style={styles.accountLabel} testID="account-subscription-scope">
        Subscription for your Amble account
      </Text>
      <PurchaseStatus state={state} errorCode={errorCode} storeUnavailable={storeUnavailable} />
      {!holdsPlan ? <Text style={styles.intro}>{INTRO}</Text> : null}
      <Text style={styles.text} testID="account-host-account-note">
        {t("purchaseHostNote.mobileNote")}
      </Text>
      <SubscriptionPolicy
        url={nativeSubscriptionTermsUrl(Platform.OS, catalog.termsUrl)}
        title="Subscription terms"
      />
      <SubscriptionPolicy url={catalog.privacyUrl} title="Privacy policy" />
      {!holdsPlan ? <SharedCapabilities /> : null}
      {UPGRADE_PLANS.map((plan) => (
        <NativePlanChoice
          key={plan.tier}
          plan={plan}
          selected={plan.tier === tier}
          price={
            planPrices?.catalog === catalog && planPrices.attempt === storeAttempt
              ? planPrices.values[plan.tier]
              : undefined
          }
          busy={busy}
          offer={planOffer(entitlement, plan.tier, NATIVE_STORE)}
          onTier={setTier}
          onBuy={buy}
          checkoutDisabled={checkoutDisabled}
          checkoutLabel={checkoutLabel}
        />
      ))}
      {canBuy && (storeUnavailable || state === "failed") && !price ? (
        <Button onPress={retryStore}>Retry store connection</Button>
      ) : null}
      <ManageInStore emphasized={holdsPlan && !canBuy} disabled={busy} />
      <Button variant="outline" disabled={!controller || busy} onPress={restore}>
        Restore purchases
      </Button>
      <Button
        variant="ghost"
        disabled={!controller || state === "processing" || state === "verifying"}
        onPress={refresh}
      >
        {state === "status-unavailable"
          ? t("mobileSubscriptionRead.retry")
          : "Refresh subscription status"}
      </Button>
      <Text style={styles.text}>
        One subscription covers your Amble account. It renews monthly until you cancel it in
        {` ${STORE_NAME}`}; cancelling keeps access until the paid period ends. Your store shows the
        price and terms before you confirm.
      </Text>
    </>
  );
}
function PurchaseStatus({
  state,
  errorCode,
  storeUnavailable,
}: {
  state: SubscriptionState;
  errorCode: string | null;
  storeUnavailable: boolean;
}) {
  const { t } = useTranslation();
  let text = messages[state];
  if (state === "checking") text = t("mobileSubscriptionRead.checking");
  else if (state === "status-unavailable") text = t(readFailureMessageKey(errorCode));
  else if (state === "failed" && errorCode) text = NATIVE_ERROR_MESSAGES[errorCode] ?? text;
  return (
    <>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {text}
      </Text>
      {state === "status-unavailable" && errorCode ? (
        <Text style={styles.text}>{errorCode}</Text>
      ) : null}
      {storeUnavailable ? (
        <Text style={styles.text}>{t("mobileSubscriptionRead.storeUnavailable")}</Text>
      ) : null}
    </>
  );
}

/**
 * The platform store's own manage/cancel route. It needs no Amble catalog or controller, so
 * it stays reachable while the catalog loads or fails. Opening the store changes nothing
 * by itself; Refresh reads the result afterwards.
 */
function ManageInStore({ emphasized, disabled }: { emphasized: boolean; disabled: boolean }) {
  const [failed, setFailed] = useState(false);
  const manage = useCallback(() => {
    setFailed(false);
    openStoreSubscriptions().catch(() => setFailed(true));
  }, []);
  return (
    <>
      <Button
        variant={emphasized ? "default" : "outline"}
        disabled={disabled}
        onPress={manage}
        testID="account-subscription-manage"
      >
        {`Manage or cancel in ${STORE_NAME}`}
      </Button>
      {failed ? (
        <Text
          style={styles.error}
          accessibilityRole="alert"
          testID="account-subscription-manage-error"
        >
          {MANAGE_UNAVAILABLE}
        </Text>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: { gap: theme.spacing[3], padding: theme.spacing[4] },
  intro: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
  },
  shared: { gap: theme.spacing[2] },
  blockHeading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  plan: {
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[4],
  },
  planRecommended: {
    borderColor: theme.colors.borderAccent,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  planName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  planHeadline: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  planPrice: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
  },
  leadIn: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  features: { gap: theme.spacing[2] },
  featureRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  featureMarker: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  featureLabel: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  accountLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  error: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
