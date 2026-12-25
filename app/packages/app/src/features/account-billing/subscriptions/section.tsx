import type { BillingFounding } from "@/desktop/host";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import Minus from "lucide-react-native/icons/minus";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { StatusBadge } from "@/components/ui/status-badge";
import { PrivacyPolicyLink } from "@/features/account-billing/legal/policy";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import type { Theme } from "@/styles/theme";
import {
  billingPortalAvailable,
  cancelsInPortal,
  formatBillingDate,
  planAnnualPrice,
  planMonthlyPrice,
  referralAmountForTier,
  type PublicReferral,
  type PublicUpgrade,
  foundingMemberCents,
  foundingCancelWarning,
} from "./billing-status";
import {
  UPGRADE_PLANS,
  formatUsdCents,
  monthlyPriceParts,
  planAction,
  type PaidTierId,
  type PlanAction,
  type PlanFeature,
  type HeldTierId,
  type UpgradePlan,
} from "./plans";
import {
  BILLING_HELP_COPY,
  CANCEL_NO_REFUND_COPY,
  CHECKOUT_UNAVAILABLE,
  SIGN_IN_REASON,
  STORE_PURCHASES_UNAVAILABLE,
  useUpgrade,
  type BillingTerm,
  type UpgradeController,
} from "./upgrade";
import { AllPlanLimits } from "./plan-limits";

/**
 * Upgrade surface for the desktop and browser builds. Native uses the App Store /
 * Play purchase sheet instead (`section.native.tsx`). Upgrades require an account,
 * so a signed-out user sees the plans disabled with the reason and a sign-in route.
 */
export function SubscriptionSection({
  onSignIn,
  summary,
}: { onSignIn?: () => void; summary?: ReactNode; onVerifiedStatus?: () => void } = {}) {
  const upgrade = useUpgrade();
  if (isMacAppStoreDesktop()) return <StoreMembership summary={summary} />;
  if (!upgrade.known) return null;
  // Without an account/billing bridge this platform cannot upgrade. Keep the
  // membership information reachable with one truthful state instead of a wall
  // of disabled plan buttons or an endless unknown.
  if (!upgrade.bridge) return <SubscriptionPlatformUnavailable />;
  return <AccountUpgrade upgrade={upgrade} onSignIn={onSignIn} summary={summary} />;
}

function StoreMembership({ summary }: { summary?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("Membership")} testID="account-store-membership">
      {summary}
      <Text style={styles.note}>{t(STORE_PURCHASES_UNAVAILABLE)}</Text>
      <View style={styles.policy}>
        <PrivacyPolicyLink />
      </View>
    </SettingsSection>
  );
}

function SubscriptionPlatformUnavailable() {
  const { t } = useTranslation();
  return (
    <SettingsSection
      title={t("settings.subscription.title", { defaultValue: "Membership" })}
      info={t("settings.subscription.info", {
        defaultValue: "Membership applies to your Amble account.",
      })}
      testID="account-upgrade-unavailable"
    >
      <View style={styles.plansCompact} testID="account-upgrade-unavailable-note">
        <Text style={styles.note}>
          {t("settings.subscription.unavailable", {
            defaultValue:
              "Membership plans are not available in this build. You can keep using local projects and paired devices without an account.",
          })}
        </Text>
        <View style={styles.policy}>
          <PrivacyPolicyLink />
        </View>
      </View>
    </SettingsSection>
  );
}

function AccountUpgrade({
  upgrade,
  onSignIn,
  summary,
}: {
  upgrade: UpgradeController;
  onSignIn?: () => void;
  /** The account's current plan, shown under the heading before the plans. */
  summary?: ReactNode;
}) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const {
    available,
    connected,
    status,
    error,
    busy,
    currentTier,
    cancelAtPeriodEnd,
    paidUntil,
    checkout,
    managePlan,
    managing,
    upgradeQuote,
    upgrade: runUpgrade,
  } = upgrade;
  const renewsOn = formatBillingDate(paidUntil);
  const hasPlan = connected && currentTier !== null && currentTier !== "free";
  // Web and desktop checkout only: the store flow (section.native) is always monthly.
  const [term, setTerm] = useState<BillingTerm>("month");
  const yearlyOffered =
    status?.enabled === true &&
    (status.annualAmounts.premium !== null || status.annualAmounts.ai !== null);
  const chosenTerm: BillingTerm = yearlyOffered ? term : "month";
  const heldYearly = status?.interval === "year";
  const startCheckout = useCallback(
    (tier: PaidTierId, interval: BillingTerm, founding: boolean) =>
      void checkout(tier, founding ? { interval, founding: true } : { interval }),
    [checkout],
  );
  const founding = status?.enabled ? (status.founding ?? null) : null;

  return (
    <SettingsSection
      title={t("planCard.title")}
      info="Plans apply to your account. Monthly billing, in USD. You review the plan name, price and terms on the secure checkout page before you pay."
      testID="account-upgrade"
    >
      {summary}
      {connected ? (
        <Text style={styles.note} testID="account-host-account-note">
          {t("purchaseHostNote.note")}
        </Text>
      ) : null}
      {yearlyOffered ? <TermToggle term={chosenTerm} onChange={setTerm} /> : null}
      <View
        style={[styles.plans, isCompact ? styles.plansCompact : null]}
        testID="account-upgrade-plans"
      >
        {UPGRADE_PLANS.map((plan) => {
          const action = planAction(currentTier, plan.tier);
          const yearlyPrice = chosenTerm === "year" ? planAnnualPrice(status, plan.tier) : null;
          const cardTerm: BillingTerm = yearlyPrice ? "year" : "month";
          // An annual Premium term is changed in the billing portal; there is no in-place
          // Pro upgrade for it (the server returns no quote).
          const portalUpgrade = action === "upgrade" && currentTier === "premium" && heldYearly;
          return (
            <PlanCard
              key={plan.tier}
              plan={plan}
              price={yearlyPrice ?? planMonthlyPrice(status, plan.tier)}
              founding={
                plan.tier === "premium" &&
                cardTerm === "month" &&
                action === "new" &&
                founding &&
                !founding.member
                  ? founding
                  : null
              }
              monthlyEquivalentCents={yearlyPrice ? Math.round(yearlyPrice.cents / 12) : null}
              term={cardTerm}
              action={action}
              quote={action === "upgrade" ? upgradeQuote : null}
              busy={busy === plan.tier || (portalUpgrade && managing)}
              disabled={!available || !connected || busy !== null || action === "downgrade"}
              // A prorated upgrade needs a Stripe subscription to modify. A business
              // licence is granted out of band, so its Pro move starts a checkout.
              proratedUpgrade={action === "upgrade" && currentTier === "premium" && !heldYearly}
              portalUpgrade={portalUpgrade}
              onCheckout={startCheckout}
              onUpgrade={runUpgrade}
              onPortal={managePlan}
            />
          );
        })}
      </View>
      <AllPlanLimits Row={FeatureRow} />
      {!connected ? (
        <>
          <Text style={styles.note} testID="account-upgrade-sign-in-reason">
            {SIGN_IN_REASON}
          </Text>
          {onSignIn ? (
            <Button variant="outline" onPress={onSignIn}>
              Sign in
            </Button>
          ) : null}
        </>
      ) : null}
      {hasPlan ? (
        <PlanTermNote
          interval={status?.interval ?? null}
          seats={currentTier === "business" ? (status?.seats ?? null) : null}
          managing={managing}
          onManage={managePlan}
          canManage={billingPortalAvailable(status) && available}
        />
      ) : null}
      {hasPlan && !cancelAtPeriodEnd && renewsOn ? (
        <Text style={styles.note} testID="account-upgrade-term">
          {`Renews on ${renewsOn}.`}
        </Text>
      ) : null}
      {hasPlan && cancelsInPortal(status) ? <SubscriptionCancellation upgrade={upgrade} /> : null}
      {connected && available ? (
        <ReferralPanel upgrade={upgrade} enabled={status?.enabled === true} tier={currentTier} />
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {!available ? <Text style={styles.note}>{CHECKOUT_UNAVAILABLE}</Text> : null}
      {connected ? <Text style={styles.note}>{BILLING_HELP_COPY}</Text> : null}
      <View style={styles.policy}>
        <PrivacyPolicyLink />
      </View>
    </SettingsSection>
  );
}

/** Monthly / Yearly choice. Shown only where the server reports a yearly price. */
function TermToggle({ term, onChange }: { term: BillingTerm; onChange(term: BillingTerm): void }) {
  const { t } = useTranslation();
  const monthly = useCallback(() => onChange("month"), [onChange]);
  const yearly = useCallback(() => onChange("year"), [onChange]);
  return (
    <View style={styles.termToggle} testID="account-upgrade-term-toggle">
      <Button
        variant={term === "month" ? "default" : "outline"}
        size="sm"
        onPress={monthly}
        testID="account-upgrade-term-month"
      >
        {t("planCard.monthly")}
      </Button>
      <Button
        variant={term === "year" ? "default" : "outline"}
        size="sm"
        onPress={yearly}
        testID="account-upgrade-term-year"
      >
        {t("planCard.yearly")}
      </Button>
    </View>
  );
}

/**
 * The held plan's term and seat count. A term or seat change happens in the billing portal,
 * never as an in-app checkout, so the note carries that route.
 */
function PlanTermNote({
  interval,
  seats,
  managing,
  canManage,
  onManage,
}: {
  interval: "month" | "year" | null;
  seats: number | null;
  managing: boolean;
  canManage: boolean;
  onManage(): Promise<unknown>;
}) {
  const manage = useCallback(() => void onManage(), [onManage]);
  if (interval === null && seats === null) return null;
  const parts = [
    interval === "year" ? "Billed yearly" : interval === "month" ? "Billed monthly" : null,
    seats !== null ? `${seats} seats` : null,
  ].filter((part): part is string => part !== null);
  return (
    <View style={styles.cancellation} testID="account-upgrade-plan-term">
      <Text style={styles.note} testID="account-upgrade-plan-term-text">
        {`${parts.join(", ")}. Change the billing term or the number of seats in the billing portal.`}
      </Text>
      {canManage ? (
        <Button variant="outline" size="sm" disabled={managing} onPress={manage}>
          {managing ? "Opening the billing portal..." : "Open billing portal"}
        </Button>
      ) : null}
    </View>
  );
}

/**
 * The in-app cancellation surface. It only renders for a signed-in account with
 * a paid subscription, and only where the billing bridge exists. Cancellation
 * uses the Stripe billing portal. The user
 * keeps the paid period and no refund is issued from here.
 */
function SubscriptionCancellation({ upgrade }: { upgrade: UpgradeController }) {
  const [confirming, setConfirming] = useState(false);
  const { cancelAtPeriodEnd, paidUntil, managing, cancel } = upgrade;
  const busyLabel = "Opening the billing portal...";
  const endsOn = formatBillingDate(paidUntil);
  const founderCents = foundingMemberCents(upgrade.status);
  const keep = useCallback(() => setConfirming(false), []);
  const start = useCallback(() => setConfirming(true), []);
  const confirm = useCallback(() => {
    setConfirming(false);
    void cancel();
  }, [cancel]);
  if (cancelAtPeriodEnd) {
    return (
      <View style={styles.cancellation} testID="account-subscription-cancelling">
        <Text style={styles.note}>
          {endsOn
            ? `Cancels on ${endsOn}; access until then.`
            : "Cancels at the end of the paid period; access until then."}
        </Text>
        <Text style={styles.note}>{CANCEL_NO_REFUND_COPY}</Text>
      </View>
    );
  }
  return (
    <View style={styles.cancellation} testID="account-subscription-cancel">
      {confirming ? (
        <>
          {founderCents !== null ? (
            <Text style={styles.error} accessibilityRole="alert" testID="account-cancel-founding">
              {foundingCancelWarning(founderCents)}
            </Text>
          ) : null}
          <Text style={styles.note}>{CANCEL_NO_REFUND_COPY}</Text>
          <View style={styles.cancelActions}>
            <Button variant="secondary" disabled={managing} onPress={keep}>
              Keep subscription
            </Button>
            <Button variant="outline" disabled={managing} onPress={confirm}>
              {managing ? busyLabel : "Confirm cancellation"}
            </Button>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.note}>
            Cancel your subscription. It stays active until the end of the paid period.
          </Text>
          <Button variant="outline" onPress={start}>
            Cancel subscription
          </Button>
        </>
      )}
    </View>
  );
}

/**
 * What the referrer sees about their own earnings. Counts only — the server
 * never sends which accounts redeemed the code.
 */
function referralProgressCopy(referral: PublicReferral, amountCents: number): string {
  const amount = formatUsdCents(amountCents);
  const pending =
    referral.creditPendingCents > 0
      ? ` ${formatUsdCents(referral.creditPendingCents)} more applies to your next payment.`
      : "";
  if (referral.creditGrantedCents > 0)
    return `${formatUsdCents(referral.creditGrantedCents)} in referral credit has been applied to your account.${pending}`;
  if (referral.friendsPaid > 0)
    return `A friend's first payment cleared. Your ${amount} credit applies to your next payment.`;
  if (referral.friendsRedeemed > 0) {
    const friends = referral.friendsRedeemed === 1 ? "friend has" : "friends have";
    return `${referral.friendsRedeemed} ${friends} used your code. You get ${amount} in credit when their first payment clears.`;
  }
  return `No one has used your code yet. A friend gets ${amount} off their first paid month.`;
}

/** The friend's side of a redeemed code, or null when they redeemed none. */
function referralDiscountCopy(referral: PublicReferral): string | null {
  const status = referral.myRedemption?.status;
  const amount = formatUsdCents(referral.myRedemption?.amountCents ?? referral.amountCents);
  if (status === "paid")
    return `Your ${amount} referral discount was applied to your first payment.`;
  if (status === "applied")
    return `Your ${amount} referral discount is attached to your current checkout.`;
  if (status === "redeemed")
    return `Your ${amount} referral discount applies at your next checkout.`;
  return null;
}

/**
 * The referral surface. The server owns the code, its amount, eligibility and
 * the one-code-per-account rule; this panel shows the caller's progress and
 * submits a code. It renders only where the billing bridge exists, because the
 * referral discount is applied on the Stripe checkout.
 */
function ReferralPanel({
  upgrade,
  enabled,
  tier,
}: {
  upgrade: UpgradeController;
  enabled: boolean;
  tier: HeldTierId | "free" | null;
}) {
  const { referral, referralBusy, redeem } = upgrade;
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const codeInput = useRef<EditingTextInputHandle | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    },
    [],
  );
  const copy = useCallback(async () => {
    if (!referral?.code) return;
    try {
      // Loaded on demand: the clipboard module must not join every consumer's
      // module graph through the feature entry (it is irrelevant until a copy).
      const { copyToClipboard } = await import("@/utils/copy-to-clipboard");
      await copyToClipboard(referral.code);
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      /* The code stays selectable when the clipboard is unavailable. */
    }
  }, [referral?.code]);
  const copyCode = useCallback(() => {
    void copy();
  }, [copy]);
  const submit = useCallback(() => {
    const value = code.trim();
    if (!value || referralBusy) return;
    void (async () => {
      if (!(await redeem(value))) return;
      setCode("");
      codeInput.current?.reset();
    })();
  }, [code, redeem, referralBusy]);

  if (!enabled || referral === null) {
    return (
      <View style={styles.referral} testID="account-referral">
        <Text style={styles.referralTitle}>Refer a friend</Text>
        <Text style={styles.note} testID="account-referral-unavailable">
          {enabled
            ? "Referral details could not be loaded. Reopen this page to try again."
            : "Referral codes are not available for this build."}
        </Text>
      </View>
    );
  }
  const discountCopy = referralDiscountCopy(referral);
  const rewardCents = referralAmountForTier(referral, tier);
  // Business earns no referral reward, so no offer is shown there; a code already redeemed still reads.
  if (rewardCents === null)
    return (
      <View style={styles.referral} testID="account-referral">
        <Text style={styles.referralTitle}>Refer a friend</Text>
        <Text style={styles.note} testID="account-referral-none">
          Referral rewards are not offered on Amble Business.
        </Text>
        {discountCopy ? (
          <Text style={styles.note} testID="account-referral-my-redemption">
            {discountCopy}
          </Text>
        ) : null}
      </View>
    );
  return (
    <View style={styles.referral} testID="account-referral">
      <Text style={styles.referralTitle}>Refer a friend</Text>
      <Text style={styles.note}>
        Share your code. One code applies per account, and codes cannot stack.
      </Text>
      <View style={styles.referralCodeRow}>
        <Text style={styles.referralCode} selectable testID="account-referral-code">
          {referral.code ?? "Unavailable"}
        </Text>
        <Button variant="outline" disabled={!referral.code} onPress={copyCode}>
          {copied ? "Copied" : "Copy code"}
        </Button>
      </View>
      <Text style={styles.note} testID="account-referral-progress">
        {referralProgressCopy(referral, rewardCents)}
      </Text>
      {discountCopy ? (
        <Text style={styles.note} testID="account-referral-my-redemption">
          {discountCopy}
        </Text>
      ) : null}
      <Field
        label="Have a code?"
        hint="One code per account. Codes cannot stack."
        testID="account-referral-redeem"
      >
        <View style={styles.referralRedeemRow}>
          <View style={styles.referralRedeemInput}>
            <FormTextInput
              ref={codeInput}
              size="sm"
              initialValue=""
              onChangeText={setCode}
              placeholder="AMBLE-XXXXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              editable={!referralBusy}
              testID="account-referral-redeem-input"
            />
          </View>
          <Button
            variant="outline"
            disabled={referralBusy || code.trim().length < 4}
            onPress={submit}
          >
            {referralBusy ? "Applying..." : "Apply code"}
          </Button>
        </View>
      </Field>
    </View>
  );
}

/** The card's action label key. An in-place upgrade has its own busy copy. */
function planButtonKey(action: PlanAction, portalUpgrade: boolean, busy: boolean): string {
  if (portalUpgrade) return busy ? "planCard.openingPortal" : "planCard.changeInPortal";
  if (!busy) return "planCard.upgradeTo";
  return action === "upgrade" ? "planCard.confirming" : "planCard.starting";
}

function PlanCard({
  plan,
  price,
  founding,
  monthlyEquivalentCents,
  term,
  action,
  quote,
  busy,
  disabled,
  proratedUpgrade,
  portalUpgrade,
  onCheckout,
  onUpgrade,
  onPortal,
}: {
  plan: UpgradePlan;
  price: ReturnType<typeof planMonthlyPrice>;
  /** Set only when this card's checkout is charged the founding price. */
  founding: BillingFounding | null;
  /** Yearly cards show the monthly equivalent as secondary text. */
  monthlyEquivalentCents: number | null;
  term: BillingTerm;
  action: PlanAction;
  quote: PublicUpgrade | null;
  busy: boolean;
  disabled: boolean;
  /** True only when the held tier has a Stripe subscription to modify. */
  proratedUpgrade: boolean;
  /** An annual Premium term moves to Pro in the billing portal, not in place. */
  portalUpgrade: boolean;
  onCheckout(tier: PaidTierId, interval: BillingTerm, founding: boolean): void;
  onUpgrade(tier: PaidTierId): void;
  onPortal(): Promise<unknown>;
}) {
  const press = useCallback(() => {
    if (portalUpgrade) void onPortal();
    else if (proratedUpgrade) onUpgrade(plan.tier);
    else onCheckout(plan.tier, term, founding !== null);
  }, [founding, onCheckout, onPortal, onUpgrade, plan.tier, portalUpgrade, proratedUpgrade, term]);
  const { t } = useTranslation();
  const current = action === "current";
  const parts = price
    ? monthlyPriceParts(founding ? { cents: founding.priceCents, interval: "month" } : price)
    : null;
  const amount =
    parts && plan.priceStartsAt ? t("planCard.fromPrice", { amount: parts.amount }) : parts?.amount;
  const interval = t(term === "year" ? "planCard.perYear" : "planCard.perMonth");
  let footnote = "planCard.priceAtCheckout";
  if (parts) footnote = term === "year" ? "planCard.billedYearly" : "planCard.billedMonthly";
  return (
    <View
      style={[styles.plan, plan.recommended ? styles.planRecommended : null]}
      testID={`account-upgrade-plan-${plan.tier}`}
    >
      <View style={styles.planHeader}>
        <Text style={styles.planName}>{plan.name}</Text>
        <View style={styles.planBadges}>
          {plan.recommended ? <StatusBadge label={t("planCard.recommended")} /> : null}
          {current ? <StatusBadge label={t("planCard.included")} variant="success" /> : null}
        </View>
      </View>
      <Text style={styles.headline} testID={`account-upgrade-plan-${plan.tier}-headline`}>
        {t(`planCard.headline.${plan.tier}`)}
      </Text>
      {parts ? (
        <Text
          style={styles.price}
          testID={`account-upgrade-plan-${plan.tier}-price`}
          accessibilityLabel={`${amount} ${interval}`}
        >
          {amount}
          <Text style={styles.priceInterval}>{` ${interval}`}</Text>
        </Text>
      ) : null}
      {founding && price ? (
        <Text style={styles.note} testID={`account-upgrade-plan-${plan.tier}-founding`}>
          {`Founding price, normally ${formatUsdCents(price.cents)}. ${founding.remaining} of ${founding.limit} left. Yours while you stay subscribed.`}
        </Text>
      ) : null}
      {monthlyEquivalentCents !== null ? (
        <Text style={styles.note} testID={`account-upgrade-plan-${plan.tier}-monthly-equivalent`}>
          {t("planCard.aboutMonthly", { amount: formatUsdCents(monthlyEquivalentCents) })}
        </Text>
      ) : null}
      {current ? (
        <Button variant="secondary" disabled>
          {t("planCard.currentPlan")}
        </Button>
      ) : (
        <Button
          variant={plan.recommended ? "default" : "secondary"}
          disabled={disabled}
          onPress={press}
        >
          {t(planButtonKey(action, portalUpgrade, busy), { plan: plan.name })}
        </Button>
      )}
      {action === "downgrade" ? (
        <Text style={styles.note} testID={`account-upgrade-plan-${plan.tier}-downgrade`}>
          {t("planCard.downgrade")}
        </Text>
      ) : null}
      {action === "upgrade" && quote ? (
        <Text style={styles.credit} testID={`account-upgrade-plan-${plan.tier}-credit`}>
          {t("planCard.credit", {
            plan: plan.name,
            price: formatUsdCents(quote.priceCents),
            credit: formatUsdCents(quote.creditCents),
            due: formatUsdCents(quote.amountDueCents),
          })}
          {quote.leftoverCents > 0
            ? t("planCard.leftover", { amount: formatUsdCents(quote.leftoverCents) })
            : ""}
        </Text>
      ) : null}
      {plan.lowerTierName ? (
        <Text style={styles.leadIn}>
          {t("planCard.everythingIn", { plan: plan.lowerTierName })}
        </Text>
      ) : null}
      <View style={styles.features}>
        {plan.highlights.map((feature) => (
          <FeatureRow key={feature.key} feature={feature} />
        ))}
      </View>
      <Text style={styles.footnote}>{t(footnote)}</Text>
    </View>
  );
}

function FeatureRow({ feature }: { feature: PlanFeature }) {
  const { t } = useTranslation();
  return (
    <View style={styles.featureRow}>
      <ThemedFeatureGlyph included={feature.included} uniProps={featureIconMapping} />
      <Text style={styles.featureLabel}>{t(`planCard.${feature.key}`, feature.values)}</Text>
    </View>
  );
}

function FeatureGlyph({
  included,
  color,
  size,
}: {
  included: boolean;
  color?: string;
  size?: number;
}) {
  const Icon = included ? Check : Minus;
  return <Icon color={color} size={size} />;
}

const ThemedFeatureGlyph = withUnistyles(FeatureGlyph);

const featureIconMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

const styles = StyleSheet.create((theme) => ({
  plans: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.spacing[4],
  },
  plansCompact: {
    flexDirection: "column",
  },
  plan: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[4],
  },
  planRecommended: {
    borderColor: theme.colors.accent,
    backgroundColor: theme.colors.accentTint,
  },
  planHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  planBadges: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  planName: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  headline: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["2xl"],
    fontWeight: theme.fontWeight.semibold,
  },
  price: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize["4xl"],
    fontWeight: theme.fontWeight.semibold,
  },
  priceInterval: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  leadIn: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  features: {
    gap: theme.spacing[2],
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  featureLabel: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  footnote: {
    marginTop: "auto",
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  error: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  credit: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  termToggle: { flexDirection: "row", gap: theme.spacing[2], alignSelf: "flex-start" },
  cancellation: {
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    alignItems: "flex-start",
  },
  referral: {
    alignSelf: "stretch",
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
    alignItems: "flex-start",
  },
  referralTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  referralCodeRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  referralCode: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    letterSpacing: 1,
  },
  referralRedeemRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: theme.spacing[2],
  },
  referralRedeemInput: {
    flex: 1,
    minWidth: 0,
  },
  cancelActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  policy: {
    // A ghost button insets its label by its horizontal padding and border, so
    // "Privacy policy" would start right of the notes above it. Pull the box
    // back onto the section rail; the hit area grows outward instead.
    marginLeft: -(theme.spacing[4] + theme.borderWidth[1]),
    alignItems: "flex-start",
  },
}));
