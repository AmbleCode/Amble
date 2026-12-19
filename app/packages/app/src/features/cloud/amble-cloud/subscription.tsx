import { useCallback, useMemo, useRef, useState } from "react";
import { SettingsPlainRows } from "@/components/settings/plain-rows";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import {
  CHECKOUT_UNAVAILABLE,
  STORE_PURCHASES_UNAVAILABLE,
  formatBillingDate,
  type UpgradeController,
} from "@/features/account-billing/subscriptions";

/**
 * What the Cloud subscription row can honestly say. Cloud is part of Amble Pro and above, so
 * there is no price and no purchase: a Free or Premium account is offered the Pro upgrade, and
 * `active` / `ending` only describe a legacy add-on that is still running.
 */
export type CloudSubscriptionView =
  | { kind: "loading" }
  | { kind: "signed-out" }
  | { kind: "unavailable"; detail: string | null }
  | { kind: "included"; renewalEndsOn: string | null }
  | { kind: "not-in-plan" }
  | { kind: "upgrade"; from: "free" | "premium" }
  | { kind: "active"; on: string | null }
  | { kind: "ending"; on: string | null };

type CloudSubscriptionInput = Pick<
  UpgradeController,
  "known" | "connected" | "available" | "status" | "bridge" | "error" | "currentTier"
>;

/** Why this device cannot start a purchase: the store edition or a platform without checkout. */
function unavailablePlatformDetail(): string {
  return isMacAppStoreDesktop() ? STORE_PURCHASES_UNAVAILABLE : CHECKOUT_UNAVAILABLE;
}

/** The view for a verified Cloud block that already grants Cloud; null when it does not. */
function viewForCloud(
  cloud: NonNullable<NonNullable<CloudSubscriptionInput["status"]>["cloud"]>,
): CloudSubscriptionView | null {
  const on = formatBillingDate(cloud.paidUntil);
  if (cloud.state === "included")
    return { kind: "included", renewalEndsOn: cloud.overlap ? on : null };
  if (cloud.state === "active") return { kind: "active", on };
  if (cloud.state === "ending") return { kind: "ending", on };
  return null;
}

/**
 * Derive the view from verified billing state only. A missing, unreadable or unconfigured
 * reply is "unavailable", never an assumed unpaid or paid state. An Amble Pro (or above) account
 * is never offered anything to buy.
 */
export function cloudSubscriptionView(upgrade: CloudSubscriptionInput): CloudSubscriptionView {
  if (!upgrade.known) return { kind: "loading" };
  if (!upgrade.bridge) return { kind: "unavailable", detail: null };
  if (!upgrade.connected) return { kind: "signed-out" };
  if (!upgrade.available) return { kind: "unavailable", detail: unavailablePlatformDetail() };
  const { status } = upgrade;
  if (!status)
    return upgrade.error ? { kind: "unavailable", detail: upgrade.error } : { kind: "loading" };
  if (!status.enabled) return { kind: "unavailable", detail: upgrade.error };
  const granted = status.cloud ? viewForCloud(status.cloud) : null;
  if (granted) return granted;
  const tier = upgrade.currentTier;
  // Business has no Cloud (plan lineup 2026-11-17); only a granted Cloud state above shows it.
  if (tier === "business") return { kind: "not-in-plan" };
  if (tier === "ai" || tier === "enterprise") return { kind: "included", renewalEndsOn: null };
  if (tier === "free" || tier === "premium") return { kind: "upgrade", from: tier };
  return { kind: "unavailable", detail: upgrade.error };
}

interface RowActions {
  readonly upgrade: UpgradeController;
  readonly awaitingPayment: boolean;
  readonly goPro: (from: "free" | "premium") => void;
  readonly manage: () => void;
}

function ManageButton({ upgrade, manage }: Pick<RowActions, "upgrade" | "manage">) {
  const { t } = useTranslation();
  return (
    <Button
      variant="outline"
      disabled={upgrade.managing}
      onPress={manage}
      testID="amble-cloud-manage"
    >
      {upgrade.managing ? t("ambleCloud.opening") : t("ambleCloud.manage")}
    </Button>
  );
}

function IncludedRow({
  view,
  actions,
}: {
  view: Extract<CloudSubscriptionView, { kind: "included" }>;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const hint = view.renewalEndsOn
    ? `${t("ambleCloud.includedHint")} ${t("ambleCloud.includedOverlap", { date: view.renewalEndsOn })}`
    : t("ambleCloud.includedHint");
  return (
    <SettingsRow
      label={t("ambleCloud.includedLabel")}
      hint={hint}
      error={actions.upgrade.error ?? undefined}
      testID="amble-cloud-included"
    >
      {view.renewalEndsOn ? (
        <ManageButton upgrade={actions.upgrade} manage={actions.manage} />
      ) : null}
    </SettingsRow>
  );
}

function activeHint(view: { kind: "active" | "ending"; on: string | null }, t: TFunction): string {
  if (view.kind === "ending") return t("ambleCloud.endingHint");
  return view.on ? t("ambleCloud.activeHint", { date: view.on }) : t("ambleCloud.activeHintNoDate");
}

type TFunction = ReturnType<typeof useTranslation>["t"];

function PaidRow({
  view,
  actions,
}: {
  view: Extract<CloudSubscriptionView, { kind: "active" | "ending" }>;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const label =
    view.kind === "ending" && view.on
      ? t("ambleCloud.endingLabel", { date: view.on })
      : t("ambleCloud.activeLabel");
  return (
    <SettingsRow
      label={label}
      hint={activeHint(view, t)}
      error={actions.upgrade.error ?? undefined}
      testID={`amble-cloud-${view.kind}`}
    >
      <ManageButton upgrade={actions.upgrade} manage={actions.manage} />
    </SettingsRow>
  );
}

/** The plan step already says what Cloud needs, so this is only the action and its result. */
function UpgradeAction({
  view,
  actions,
}: {
  view: Extract<CloudSubscriptionView, { kind: "upgrade" }>;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const { upgrade } = actions;
  const busy = upgrade.busy !== null;
  return (
    <View style={styles.action} testID="amble-cloud-upgrade">
      <Button
        variant="default"
        disabled={busy || upgrade.managing}
        onPress={() => actions.goPro(view.from)}
        testID="amble-cloud-upgrade-pro"
      >
        {busy ? t("ambleCloud.opening") : t("ambleCloud.upgradeToPro")}
      </Button>
      {actions.awaitingPayment && !busy ? (
        <Text style={settingsStyles.rowHint}>{t("ambleCloud.awaitingPayment")}</Text>
      ) : null}
      {upgrade.error ? (
        <Text accessibilityRole="alert" style={settingsStyles.rowError}>
          {upgrade.error}
        </Text>
      ) : null}
    </View>
  );
}

function CloudRow({ view, actions }: { view: CloudSubscriptionView; actions: RowActions }) {
  const { t } = useTranslation();
  switch (view.kind) {
    case "loading":
      return (
        <SettingsRow label={t("ambleCloud.subscriptionLoading")} testID="amble-cloud-loading" />
      );
    case "signed-out":
      return (
        <SettingsRow
          label={t("ambleCloud.planName")}
          hint={t("ambleCloud.signInRequired")}
          testID="amble-cloud-signed-out"
        />
      );
    case "unavailable":
      return (
        <SettingsRow
          label={t("ambleCloud.purchaseUnavailable")}
          hint={view.detail ?? t("ambleCloud.purchaseUnavailableHint")}
          testID="amble-cloud-unavailable"
        />
      );
    case "not-in-plan":
      return (
        <SettingsRow
          label={t("ambleCloud.notInBusiness")}
          hint={t("ambleCloud.notInBusinessHint")}
          testID="amble-cloud-not-in-plan"
        />
      );
    case "included":
      return <IncludedRow view={view} actions={actions} />;
    case "upgrade":
      return <UpgradeAction view={view} actions={actions} />;
    case "active":
    case "ending":
      return <PaidRow view={view} actions={actions} />;
  }
}

/**
 * The Amble Cloud subscription. Cloud is included with Amble Pro and above, so the only action
 * is the Pro upgrade through the account checkout owner (Stripe-hosted, desktop and web only);
 * this surface never prices, grants or cancels anything.
 */
export function CloudSubscriptionSection({
  upgrade,
  placement = "section",
}: {
  upgrade: UpgradeController;
  placement?: "section" | "step";
}) {
  const { t } = useTranslation();
  const view = cloudSubscriptionView(upgrade);
  const [awaitingPayment, setAwaitingPayment] = useState(false);
  // A second tap before the first resolves must not open a second checkout or portal.
  const pending = useRef(false);
  const { checkout, upgrade: runUpgrade, manageCloud, managePlan } = upgrade;
  const annualPremium = upgrade.status?.interval === "year";
  const goPro = useCallback(
    async (from: "free" | "premium") => {
      if (pending.current) return;
      pending.current = true;
      try {
        // A Premium subscription is modified in place (the server prorates); Free starts a checkout.
        // An annual Premium term has no in-place upgrade; its term changes in the billing portal.
        let result;
        if (from !== "premium") result = await checkout("ai");
        else result = await (annualPremium ? managePlan() : runUpgrade("ai"));
        setAwaitingPayment(result !== null && result.code === null);
      } finally {
        pending.current = false;
      }
    },
    [annualPremium, checkout, managePlan, runUpgrade],
  );
  const manage = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      await manageCloud();
    } finally {
      pending.current = false;
    }
  }, [manageCloud]);
  const actions = useMemo(
    () => ({ upgrade, awaitingPayment, goPro, manage }),
    [upgrade, awaitingPayment, goPro, manage],
  );
  const row = <CloudRow view={view} actions={actions} />;
  if (view.kind === "upgrade") return row;
  const rows = <SettingsPlainRows>{row}</SettingsPlainRows>;
  if (placement === "step") return rows;
  return (
    <SettingsSection title={t("ambleCloud.subscription")} testID="amble-cloud-subscription">
      {rows}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  action: {
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
}));
