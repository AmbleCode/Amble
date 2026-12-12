import { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { useQueryClient } from "@tanstack/react-query";
import { RetainedPanel } from "@/components/retained-panel";
import type { AccountStatus } from "@/desktop/host";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  subscribeAccountSession,
} from "@/features/account-billing/account";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { AccountUsageSection, refreshAccountUsage } from "@/features/account-billing/account-usage";
import {
  BillingOverview,
  SubscriptionSection,
  useUpgrade,
} from "@/features/account-billing/subscriptions";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import {
  cloudCoverage,
  CloudUsageSection,
  type CloudUsageAccount,
} from "@/features/cloud/cloud-usage";
import { useHosts } from "@/runtime/host-runtime";
import { buildSettingsHostSectionRoute, buildSettingsSectionRoute } from "@/utils/host-routes";

/** Read-only account status: this page never signs in or out, Account owns that. */
function useAccountStatus(): AccountStatus | null {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  useEffect(() => {
    let current = true;
    const bridge = getAccountBridge();
    const read = () => {
      if (!bridge) return;
      void (async () => {
        let next: AccountStatus | null = null;
        try {
          next = await bridge.request({ action: "status" });
        } catch {
          next = null;
        }
        if (current) setStatus(next);
      })();
    };
    read();
    const unsubscribe = subscribeAccountSession(read);
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);
  return status;
}

function cloudUsageAccount(account: AccountStatus | null): CloudUsageAccount {
  // Without an account bridge there is no status to wait for.
  if (!account) return getAccountBridge() ? "loading" : "unavailable";
  if (account.phase === "connected") return "signed-in";
  if (account.phase === "unconfigured" || account.phase === "unavailable") return "unavailable";
  return "signed-out";
}

function BillingCloudUsage({ account }: { account: AccountStatus | null }) {
  const router = useRouter();
  const { status, currentTier } = useUpgrade();
  const openCloud = useCallback(
    () => router.push(buildSettingsSectionRoute("amble-cloud")),
    [router],
  );
  return (
    <CloudUsageSection
      account={cloudUsageAccount(account)}
      accountIdentity={account?.phase === "connected" ? account.userId : null}
      coverage={cloudCoverage(status?.cloud?.state, currentTier)}
      onOpenCloud={openCloud}
    />
  );
}

/**
 * Settings > Account > Billing. It owns the subscription and money surfaces that used to
 * sit on the Account page: the current plan and its portal link (invoices, payment method),
 * plan changes, cancellation, referrals, Hosted usage and Amble Cloud usage. Account keeps identity, sign-in
 * and deletion. Every owner below is the same component the Account page composed, so
 * status polling, checkout and refresh behave as before.
 *
 * Signed out, the page shows the account sign-in card (no billing data is claimed) and the
 * plan list with its sign-in reason. iOS omits subscription presentation for App Review but
 * still shows usage.
 */
export function BillingSettingsPage() {
  const subscriptionsEnabled = areInAppSubscriptionsEnabled();
  const account = useAccountStatus();
  const router = useRouter();
  const queryClient = useQueryClient();
  const openSignIn = useCallback(() => router.push(buildSettingsSectionRoute("account")), [router]);
  const usageServerId = useHosts()[0]?.serverId;
  const openProviderUsage = useCallback(() => {
    if (usageServerId) router.push(buildSettingsHostSectionRoute(usageServerId, "usage"));
  }, [router, usageServerId]);
  const accountIdentity = account?.phase === "connected" ? account.userId : null;
  const membershipActive =
    account !== null && account.phase !== "unconfigured" && account.phase !== "unavailable";
  const verifiedStatus = useCallback(() => {
    if (accountIdentity)
      void refreshAccountUsage(queryClient, accountIdentity, getAccountSessionGeneration());
  }, [accountIdentity, queryClient]);

  return (
    <>
      {membershipActive && account.phase !== "connected" ? (
        <SettingsSection title="Account" testID="billing-sign-in">
          <SettingsCard>
            <SettingsRow
              label="Sign in to see your billing"
              hint="Plans, invoices and usage belong to your Amble account."
            >
              <Button variant="outline" onPress={openSignIn} testID="billing-sign-in-action">
                Open Account settings
              </Button>
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {account?.phase === "unconfigured" || account?.phase === "unavailable" ? (
        <SettingsSection title="Account" testID="billing-unavailable">
          <SettingsCard>
            <SettingsRow label="Billing is unavailable" hint={account.message}>
              <Button variant="outline" onPress={openSignIn} testID="billing-unavailable-action">
                Open Account settings
              </Button>
            </SettingsRow>
          </SettingsCard>
        </SettingsSection>
      ) : null}
      {subscriptionsEnabled ? (
        <>
          <RetainedPanel active={membershipActive} style={styles.panel} testID="billing-panel">
            <BillingOverview />
          </RetainedPanel>
          <RetainedPanel
            active={membershipActive}
            style={styles.panel}
            testID="account-membership-panel"
          >
            <SubscriptionSection onSignIn={openSignIn} onVerifiedStatus={verifiedStatus} />
          </RetainedPanel>
        </>
      ) : null}
      <RetainedPanel active={!!accountIdentity} style={styles.panel} testID="account-usage-panel">
        <AccountUsageSection
          accountIdentity={accountIdentity}
          onProviderUsage={usageServerId ? openProviderUsage : undefined}
        />
      </RetainedPanel>
      <BillingCloudUsage account={account} />
    </>
  );
}

const styles = StyleSheet.create(() => ({
  // Size retained panels to their content; `flex: 0` collapsed the basis and overflowed.
  panel: { flexGrow: 0, flexShrink: 0, flexBasis: "auto" },
}));
