import { useCallback } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";

/**
 * Whether the computer takes its preview Simulator's input back from Xcode's Device Hub. Kept on
 * the computer and applied to open previews. Hidden for a computer that cannot do it.
 */
export function PreviewSimulatorControlSettings({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const mutation = useMutation({
    mutationFn: async (next: boolean) => {
      const result = await patchConfig({ previewSimulatorControl: next });
      if (!result) throw new Error(t("workspace.terminal.hostDisconnected"));
      return result;
    },
  });
  const { mutate } = mutation;
  const change = useCallback((next: boolean) => mutate(next), [mutate]);
  if (config?.previewSimulatorControl === undefined) return null;
  return (
    <SettingsSection title={t("previewSimulatorControl.section")}>
      <SettingsCard>
        <SettingsRow
          label={t("previewSimulatorControl.label")}
          hint={t("previewSimulatorControl.hint")}
          error={mutation.error?.message}
          testID="settings-preview-simulator-control"
        >
          <Switch
            value={config.previewSimulatorControl}
            onValueChange={change}
            disabled={mutation.isPending}
            accessibilityLabel={t("previewSimulatorControl.label")}
            testID="settings-preview-simulator-control-switch"
          />
        </SettingsRow>
      </SettingsCard>
    </SettingsSection>
  );
}

/** One line under an Apple preview while the switch is off. */
export function PreviewSimulatorControlNotice({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config } = useDaemonConfig(serverId);
  if (config?.previewSimulatorControl !== false) return null;
  return <Text style={styles.notice}>{t("previewSimulatorControl.limited")}</Text>;
}

const styles = StyleSheet.create((theme) => ({
  notice: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
  },
}));
