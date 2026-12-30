import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings";
import { QuickAskSettingsCard } from "@/features/navigation/desktop-background";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { settingsStyles } from "@/styles/settings";
import { HostOptionsCard } from "./host-options-card";
import { ScreenAskCard } from "./screen-ask-card";

/**
 * Settings of the desktop app on this computer: starting and staying open, and the two ways of
 * asking from any app. They are stored in the app, so they sit under This device and not under a
 * computer.
 */
export function ThisComputerAppSection() {
  const { t } = useTranslation();
  const localServerId = useLocalDaemonServerId();
  return (
    <>
      <SettingsSection title={t("settingsTabs.thisComputerApp")}>
        {localServerId ? <HostOptionsCard serverId={localServerId} /> : null}
      </SettingsSection>
      <SettingsSection title={t("desktopBackground.askSection")}>
        {localServerId ? (
          <View style={settingsStyles.section}>
            <QuickAskSettingsCard serverId={localServerId} />
          </View>
        ) : null}
        <View style={settingsStyles.section}>
          <ScreenAskCard serverId={localServerId} />
        </View>
      </SettingsSection>
    </>
  );
}
