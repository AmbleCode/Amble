import { useCallback } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Switch } from "@/components/ui/switch";
import { useAppSettings } from "@/hooks/use-settings";
import { settingsStyles } from "@/styles/settings";

/** Device-local: each phone or computer decides whether its viewer shows the microphone. */
export function AgentVoiceSettingRow() {
  const { t } = useTranslation();
  const { settings, isLoading, updateSettings } = useAppSettings();
  const toggle = useCallback(
    (enabled: boolean) => {
      // The settings store logs a failed save and the switch keeps showing the value in use.
      void updateSettings({ remoteDesktopAgentVoice: enabled }).catch(() => undefined);
    },
    [updateSettings],
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{t("remoteDesktopAgentVoice.setting.label")}</Text>
        <Text style={settingsStyles.rowHint}>{t("remoteDesktopAgentVoice.setting.hint")}</Text>
      </View>
      <Switch
        value={isLoading ? null : settings.remoteDesktopAgentVoice}
        onValueChange={toggle}
        accessibilityLabel={t("remoteDesktopAgentVoice.setting.label")}
        testID="remote-desktop-agent-voice-toggle"
      />
    </View>
  );
}
