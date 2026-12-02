import { forwardRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";

export const WorkspacesSettingsSection = forwardRef<
  View,
  { serverId: string; focused?: boolean; onLayout?: (event: LayoutChangeEvent) => void }
>(function WorkspacesSettingsSection({ serverId, focused = false, onLayout }, ref) {
  const { t } = useTranslation();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const unavailableText = host
    ? t("settings.host.workspaces.unavailable")
    : t("settings.host.notFound");

  return (
    <View
      ref={ref}
      style={[settingsStyles.section, styles.noOutline, focused && styles.focused]}
      testID="settings-projects-workspaces"
      onLayout={onLayout}
      accessible
      accessibilityLabel={t("settings.hostSections.workspaces")}
    >
      <View style={settingsStyles.sectionHeader}>
        <Text accessibilityRole="header" style={settingsStyles.sectionHeaderTitle}>
          {t("settings.hostSections.workspaces")}
        </Text>
      </View>
      {host && isConnected ? (
        <AutoArchiveMergedWorkspacesCard serverId={serverId} />
      ) : (
        <View style={settingsStyles.card}>
          <Text style={styles.unavailable}>{unavailableText}</Text>
        </View>
      )}
    </View>
  );
});

function AutoArchiveMergedWorkspacesCard({ serverId }: { serverId: string }) {
  const { config, patchConfig } = useDaemonConfig(serverId);

  const handleValueChange = useCallback(
    (next: boolean) => {
      void patchConfig({ autoArchiveAfterMerge: next }).catch((error) => {
        console.error("[HostPage] Failed to update auto-archive after merge", error);
        Alert.alert(
          "Unable to update workspaces",
          error instanceof Error ? error.message : String(error),
        );
      });
    },
    [patchConfig],
  );

  return (
    <View style={settingsStyles.card} testID="host-page-auto-archive-merged-workspaces-card">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>Archive merged PR workspaces</Text>
          <Text style={settingsStyles.rowHint}>
            Automatically archive clean Amble workspaces after their pull request is merged
          </Text>
        </View>
        <Switch
          value={config?.autoArchiveAfterMerge === true}
          onValueChange={handleValueChange}
          accessibilityLabel="Archive merged PR workspaces"
          testID="host-page-auto-archive-merged-workspaces-switch"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  noOutline: {
    outlineWidth: 0,
  },
  focused: {
    outlineColor: theme.colors.accentBright,
    outlineWidth: 2,
    outlineStyle: "solid",
    outlineOffset: -2,
    borderRadius: theme.borderRadius.lg,
  },
  unavailable: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    padding: theme.spacing[4],
  },
}));
