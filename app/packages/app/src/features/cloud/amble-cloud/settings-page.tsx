import { useTranslation } from "react-i18next";
import { SettingsPlainRows } from "@/components/settings/plain-rows";
import { View } from "react-native";
import { useRouter } from "expo-router";
import { SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import {
  useAccountSignedInState,
  type AccountSignedInState,
} from "@/features/account-billing/account/session-ui/index";
import { useUpgrade } from "@/features/account-billing/subscriptions";
import {
  CloudComputersSettings,
  type CloudComputersSettingsProps,
} from "@/features/cloud/cloud-workspaces";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { BringYourOwnCloud } from "./bring-your-own-cloud";
import { CloudSubscriptionSlot } from "./subscription-slot";

/**
 * Hosted Amble Cloud (the subscription and the account's cloud computers) needs a signed-in
 * account on Amble Pro or above (or a legacy Cloud add-on still running). A verified Free or
 * Premium account sees the upgrade note and the Pro upgrade action.
 * An unknown tier (billing unreachable) keeps the hosted controls so a paid account is never
 * locked out by a failed read. Signed out is handled separately: those controls are omitted.
 */
function useHostedCloudLocked(account: AccountSignedInState): boolean {
  const { status } = useUpgrade();
  if (account !== "signed-in") return false;
  if (status?.tier !== "free" && status?.tier !== "premium" && status?.tier !== "business")
    return false;
  const cloud = status.cloud?.state;
  return cloud !== "active" && cloud !== "ending" && cloud !== "included";
}

function HostedCloudLocked() {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("ambleCloud.title")}>
      <SettingsPlainRows>
        <SettingsRow
          label={t("ambleCloud.upgradeRequired")}
          hint={t("ambleCloud.upgradeRequiredHint")}
          testID="amble-cloud-upgrade-required"
        />
      </SettingsPlainRows>
    </SettingsSection>
  );
}

/** Signed out: one line and the existing Account sign-in entry replace every hosted control. */
function HostedCloudSignedOut() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SettingsSection title={t("ambleCloud.title")}>
      <SettingsPlainRows>
        <SettingsRow
          label={t("ambleCloud.signedOutTitle", {
            defaultValue: "Sign in to use hosted Amble Cloud",
          })}
          hint={t("ambleCloud.signedOutHint", {
            defaultValue:
              "Hosted cloud computers and the subscription belong to your Amble account. You can still use your own cloud below.",
          })}
          testID="amble-cloud-signed-out-hosted"
          stackOnCompact
        >
          <Button
            variant="outline"
            size="sm"
            onPress={() => router.push(buildSettingsSectionRoute("account"))}
            testID="amble-cloud-sign-in"
          >
            {t("ambleCloud.signedOutAction", { defaultValue: "Open Account settings" })}
          </Button>
        </SettingsRow>
      </SettingsPlainRows>
    </SettingsSection>
  );
}

export default function SettingsPage(props: CloudComputersSettingsProps) {
  const account = useAccountSignedInState();
  const locked = useHostedCloudLocked(account);
  let hosted;
  if (account === "signed-out") hosted = <HostedCloudSignedOut />;
  else if (locked)
    hosted = (
      <>
        <HostedCloudLocked />
        <CloudSubscriptionSlot />
      </>
    );
  else
    hosted = (
      <>
        <CloudSubscriptionSlot />
        <CloudComputersSettings {...props} />
      </>
    );
  return (
    <View>
      {hosted}
      <BringYourOwnCloud />
    </View>
  );
}
