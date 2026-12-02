import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { router } from "expo-router";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { requestSettingsReveal } from "@/screens/settings/settings-reveal";
import { permissionDestination, type CrossComputerCapability } from "./destination";

/** A navigation affordance only: settings owners keep saving and host authorization. */
export function HostPermissionsLink({
  serverId,
  capability,
  hint,
  hideLabel = false,
}: {
  serverId: string;
  /** The permission row the button opens and brings into view. */
  capability: CrossComputerCapability;
  hint?: string;
  /** Render the button alone, without the row label and hint. */
  hideLabel?: boolean;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => {
    const destination = permissionDestination(serverId, capability);
    requestSettingsReveal(destination.reveal);
    router.push(destination.route);
  }, [serverId, capability]);
  const button = (
    <Button variant="outline" size="sm" onPress={open} testID="host-permissions-open">
      {t("settings.aiAgents.openToolsAndPrompts")}
    </Button>
  );
  if (hideLabel) {
    return <View style={styles.buttonRow}>{button}</View>;
  }
  return (
    <SettingsRow label={t("settings.sections.permissions")} hint={hint} stackOnCompact>
      {button}
    </SettingsRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  buttonRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
  },
}));
