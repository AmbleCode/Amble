import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAddHost } from "@/hosts/add-host";

const INSTALL_COMMAND = "npm install -g @amblecode/cli";
const START_COMMAND = "amble onboard --relay";
const APPROVE_COMMAND = 'amble daemon pair --full-host --relay --device-name "My computer"';

function CommandRow({
  label,
  hint,
  command,
  testID,
}: {
  label: string;
  hint: string;
  command: string;
  testID: string;
}) {
  const { t } = useTranslation();
  const copy = useCallback(() => {
    void Clipboard.setStringAsync(command);
  }, [command]);
  const compact = useIsCompactFormFactor();
  return (
    <SettingsRow label={label} hint={hint} layout="stacked" testID={testID}>
      <View style={styles.command}>
        <Text style={styles.commandText} selectable>
          {command}
        </Text>
        <Button size={compact ? "md" : "sm"} variant="outline" onPress={copy}>
          {t("ambleCloud.byoc.copy")}
        </Button>
      </View>
    </SettingsRow>
  );
}

/**
 * Bring your own cloud: run the host on a server the person controls and reach it through
 * the relay. Never runs a command or approves a device; it names the steps and opens the
 * existing Add computer flow. Independent of Amble Cloud and its Web Access gate.
 */
export function BringYourOwnCloud() {
  const { t } = useTranslation();
  const addHost = useAddHost({ method: "link" });
  const compact = useIsCompactFormFactor();
  return (
    <SettingsSection title={t("ambleCloud.byoc.title")}>
      <SettingsCard>
        <SettingsRow
          label={t("ambleCloud.byoc.notRequired")}
          hint={t("ambleCloud.byoc.intro")}
          layout="stacked"
          testID="byoc-intro"
        >
          <View />
        </SettingsRow>
        <CommandRow
          label={t("ambleCloud.byoc.stepInstall")}
          hint={t("ambleCloud.byoc.stepInstallHint")}
          command={INSTALL_COMMAND}
          testID="byoc-step-install"
        />
        <CommandRow
          label={t("ambleCloud.byoc.stepStart")}
          hint={t("ambleCloud.byoc.stepStartHint")}
          command={START_COMMAND}
          testID="byoc-step-start"
        />
        <CommandRow
          label={t("ambleCloud.byoc.stepApprove")}
          hint={t("ambleCloud.byoc.stepApproveHint")}
          command={APPROVE_COMMAND}
          testID="byoc-step-approve"
        />
        <SettingsRow
          label={t("ambleCloud.byoc.stepConnect")}
          hint={t("ambleCloud.byoc.stepConnectHint")}
          layout="stacked"
          testID="byoc-step-connect"
        >
          <Button size={compact ? "md" : "sm"} variant="secondary" onPress={addHost}>
            {t("ambleCloud.byoc.connect")}
          </Button>
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  command: { gap: theme.spacing[2], alignSelf: "stretch" },
  commandText: {
    fontFamily: "monospace",
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
}));
