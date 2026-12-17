import { useCallback, useState } from "react";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  billingPortalAvailable,
  cancelsInPortal,
  formatBillingDate,
  foundingCancelWarning,
  foundingMemberCents,
  planAnnualPrice,
  planMonthlyPrice,
  type BillingStore,
  type PublicBillingStatus,
} from "./billing-status";
import { formatUsdCents } from "./plans";
import { tierDisplayName } from "./tier-label";
import { useUpgrade } from "./upgrade";

type Tier = ReturnType<typeof useUpgrade>["currentTier"];

/** "$15.00 / month · Billed monthly · 3 seats", from reported facts only. */
function planDetail(status: PublicBillingStatus | null, tier: Tier): string | undefined {
  const interval = status?.interval ?? null;
  const parts: string[] = [];
  if (tier === "premium" || tier === "ai") {
    const price =
      interval === "year" ? planAnnualPrice(status, tier) : planMonthlyPrice(status, tier);
    // What this account is charged can differ from the listed price.
    const founder = tier === "premium" && interval !== "year" ? foundingMemberCents(status) : null;
    const cents = founder ?? status?.heldPriceCents ?? price?.cents;
    if (cents)
      parts.push(`${formatUsdCents(cents)} / ${interval === "year" ? "year" : "month"}`);
  }
  if (interval === "year") parts.push("Billed yearly");
  if (interval === "month") parts.push("Billed monthly");
  if (tier === "business" && status?.seats) parts.push(`${status.seats} seats`);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** Where a plan bought in a phone app is changed or cancelled. */
const STORE_ROWS: Readonly<
  Record<BillingStore, { label: string; hint: string; action: string; url: string }>
> = {
  apple: {
    label: "App Store subscription",
    hint: "This plan was bought in the App Store. Change or cancel it there; Apple holds the receipts.",
    action: "Manage in the App Store",
    url: "https://apps.apple.com/account/subscriptions",
  },
  google: {
    label: "Google Play subscription",
    hint: "This plan was bought in Google Play. Change or cancel it there; Google holds the receipts.",
    action: "Manage in Google Play",
    url: "https://play.google.com/store/account/subscriptions",
  },
};

function StoreRow({ store }: { store: BillingStore }) {
  const row = STORE_ROWS[store];
  const open = useCallback(() => void openExternalUrl(row.url), [row.url]);
  return (
    <SettingsRow label={row.label} hint={row.hint} testID="billing-store">
      <Button variant="outline" onPress={open} testID="billing-open-store">
        {row.action}
      </Button>
    </SettingsRow>
  );
}

function PortalRow({
  cancels,
  founderCents,
  managing,
  onOpen,
}: {
  cancels: boolean;
  founderCents: number | null;
  managing: boolean;
  onOpen(): void;
}) {
  return (
    <SettingsRow
      label="Payment method and invoices"
      hint={
        cancels
          ? `Manage or cancel your subscription, update your card and download invoices in the Stripe billing portal.${founderCents !== null ? ` ${foundingCancelWarning(founderCents)}` : ""}`
          : "Update your card and download invoices in the Stripe billing portal."
      }
      testID="billing-portal"
    >
      <Button variant="outline" disabled={managing} onPress={onOpen} testID="billing-open-portal">
        {managing ? "Opening the billing portal..." : "Open billing portal"}
      </Button>
    </SettingsRow>
  );
}

/**
 * How this account's money is managed: its app store, the Stripe portal, or both. Only a paid
 * plan with neither a Stripe customer nor a store purchase is sent to support.
 */
function ManageRows({
  upgrade,
  paid,
  onOpen,
}: {
  upgrade: ReturnType<typeof useUpgrade>;
  paid: boolean;
  onOpen(): void;
}) {
  const store = upgrade.status?.store ?? null;
  const portal = billingPortalAvailable(upgrade.status);
  return (
    <>
      {store ? <StoreRow store={store} /> : null}
      {portal && upgrade.available ? (
        <PortalRow
          cancels={cancelsInPortal(upgrade.status)}
          founderCents={foundingMemberCents(upgrade.status)}
          managing={upgrade.managing}
          onOpen={onOpen}
        />
      ) : null}
      {paid && !portal && !store ? (
        <SettingsRow
          label="Payment method and invoices"
          hint="This plan is not billed through a card subscription here, so there are no invoices to show. Contact support for billing questions."
          testID="billing-portal-unavailable"
        />
      ) : null}
    </>
  );
}

/**
 * The top of Settings > Billing: the plan the account holds, what it costs, when it renews or
 * ends, and the route to payment methods, invoices and receipts. Invoices and payment methods
 * live in the Stripe billing portal, so this surface opens it instead of copying them.
 * Only facts the server reported are shown; a missing fact is omitted, never guessed.
 */
export function BillingOverview() {
  const upgrade = useUpgrade();
  const { known, connected, bridge, status, currentTier, paidUntil, cancelAtPeriodEnd } = upgrade;
  const managePlan = upgrade.managePlan;
  // The plan section below reports its own refusals; only a press on this row is reported here.
  const [opened, setOpened] = useState(false);
  const open = useCallback(() => {
    setOpened(true);
    void managePlan();
  }, [managePlan]);

  if (isMacAppStoreDesktop() || !known || !connected || !bridge) return null;

  const tierLabel = tierDisplayName(currentTier);
  const paid = currentTier !== null && currentTier !== "free";
  const endDate = formatBillingDate(paidUntil);
  const renewal = paid && endDate ? `${cancelAtPeriodEnd ? "Ends" : "Renews"} on ${endDate}` : null;
  const detail = paid
    ? planDetail(status, currentTier)
    : "No paid plan. Free works locally and on your own network.";

  return (
    <SettingsSection
      title="Subscription"
      info="Your plan, its price and its next payment date. Payment methods, invoices and receipts are in the billing portal."
      testID="billing-overview"
    >
      <SettingsCard>
        <SettingsRow label="Plan" hint={detail} testID="billing-plan">
          {tierLabel ? <StatusBadge label={tierLabel} /> : null}
        </SettingsRow>
        {renewal ? (
          <SettingsRow
            label={cancelAtPeriodEnd ? "Subscription ending" : "Next payment"}
            hint={
              cancelAtPeriodEnd
                ? "Cancelled. You keep access until the paid period ends."
                : "Charged to your payment method on file."
            }
            testID="billing-renewal"
          >
            <Text style={styles.value}>{renewal}</Text>
          </SettingsRow>
        ) : null}
        <ManageRows upgrade={upgrade} paid={paid} onOpen={open} />
      </SettingsCard>
      {opened && upgrade.error ? (
        <Text style={styles.error} accessibilityRole="alert" testID="billing-portal-error">
          {upgrade.error}
        </Text>
      ) : null}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  value: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.palette.red[300], fontSize: theme.fontSize.sm },
}));
