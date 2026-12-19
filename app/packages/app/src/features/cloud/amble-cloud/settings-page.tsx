import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useRouter } from "expo-router";
import { SettingsRow } from "@/components/settings";
import { SettingsPlainRows } from "@/components/settings/plain-rows";
import { Button } from "@/components/ui/button";
import {
  useAccountServiceState,
  type AccountSignedInState,
} from "@/features/account-billing/account/session-ui/index";
import { useUpgrade } from "@/features/account-billing/subscriptions";
import {
  CloudComputersSettings,
  type CloudComputersSettingsProps,
} from "@/features/cloud/cloud-workspaces";
import { buildSettingsSectionRoute } from "@/utils/host-routes";
import { BringYourOwnCloud } from "./bring-your-own-cloud";
import { HostedCloudGuide } from "./hosted-guide";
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

/** No account services in this build: say so rather than offer a sign-in that cannot work. */
function HostedCloudUnconfigured() {
  const { t } = useTranslation();
  return (
    <SettingsPlainRows>
      <SettingsRow
        label={t("ambleCloud.unconfiguredTitle", {
          defaultValue: "Hosted Amble Cloud isn't available in this build",
        })}
        hint={t("ambleCloud.unconfiguredHint", {
          defaultValue:
            "This build can't sign in to an Amble account. You can still use your own cloud below.",
        })}
        testID="amble-cloud-unconfigured"
      />
    </SettingsPlainRows>
  );
}

/** Signed out: the existing Account sign-in entry replaces every hosted control. */
function SignInAction() {
  const { t } = useTranslation();
  const router = useRouter();
  const openAccount = useCallback(
    () => router.push(buildSettingsSectionRoute("account")),
    [router],
  );
  return (
    <View style={styles.action} testID="amble-cloud-signed-out-hosted">
      <Button variant="default" onPress={openAccount} testID="amble-cloud-sign-in">
        {t("ambleCloud.setup.signInAction")}
      </Button>
    </View>
  );
}

const SIGN_IN = <SignInAction />;
const UPGRADE = <CloudSubscriptionSlot placement="step" />;
const UNCONFIGURED = <HostedCloudUnconfigured />;

/** The last step before a cloud computer exists; its control belongs to cloud-workspaces. */
function TurnOnGuide({ action }: { action: ReactNode }) {
  const cloud = useUpgrade().status?.cloud?.state;
  return (
    <HostedCloudGuide
      stage="turn-on"
      planConfirmed={cloud === "active" || cloud === "ending" || cloud === "included"}
      action={action}
    />
  );
}
const renderSetup = (control: ReactNode) => <TurnOnGuide action={control} />;

export default function SettingsPage(props: CloudComputersSettingsProps) {
  const service = useAccountServiceState();
  const account = service === "unconfigured" ? "signed-out" : service;
  const locked = useHostedCloudLocked(account);
  let hosted;
  if (service === "unconfigured") hosted = <HostedCloudGuide stage={null} action={UNCONFIGURED} />;
  else if (account === "signed-out") hosted = <HostedCloudGuide stage="sign-in" action={SIGN_IN} />;
  else if (locked) hosted = <HostedCloudGuide stage="plan" action={UPGRADE} />;
  else
    hosted = (
      <>
        <CloudComputersSettings {...props} renderSetup={renderSetup} />
        <CloudSubscriptionSlot />
      </>
    );
  return (
    <View>
      {hosted}
      <BringYourOwnCloud />
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  action: {
    alignItems: "flex-start",
  },
}));
