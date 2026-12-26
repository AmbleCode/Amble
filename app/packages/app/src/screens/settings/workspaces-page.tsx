import { useCallback } from "react";
import { Alert, View } from "react-native";
import { useTranslation } from "react-i18next";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { ArtifactRetentionSettings } from "@/features/agent-session/agent-artifacts";
import { WorkspaceCleanupSettings } from "@/features/conversations/context-handoff";
import { WorktreeDirectoryRow } from "@/features/workspaces/worktree-directory/settings-row";
import { WorktreeRetentionSection } from "@/features/workspaces/worktree-retention/settings-section";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { MetadataGenerationPage } from "./metadata-generation-page";
import { useSettingsPermissions } from "./settings-access";
import { allowsSettingsAction } from "./settings-destinations";

/** Workspaces: where worktrees go, what is cleaned up, and the text generated for them. */
export function HostWorkspacesPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const permissions = useSettingsPermissions(serverId);
  const { config } = useDaemonConfig(serverId);
  const visible = usePanelVisible();
  if (!host) return null;
  // Content stays mounted while offline or out of view, so an unsaved model choice survives and
  // its picker closes.
  return (
    <RetainedPanelActivity active={visible}>
      <View key={serverId} testID="host-workspaces-page">
        {!connected ? (
          <View style={settingsStyles.section} testID="host-workspaces-offline">
            <SettingsCard>
              <SettingsRow label={t("settings.host.workspaces.unavailable")} />
            </SettingsCard>
          </View>
        ) : null}
        <RetainedPanel active={connected} testID="host-workspaces-content">
          <View style={settingsStyles.section}>
            <SettingsCard testID="host-page-auto-archive-merged-workspaces-card">
              <ArchiveMergedRow serverId={serverId} />
              {typeof config?.worktreeDirectory === "string" ? (
                <WorktreeDirectoryRow serverId={serverId} />
              ) : null}
            </SettingsCard>
          </View>
          <WorktreeRetentionSection serverId={serverId} />
          {allowsSettingsAction(permissions, "hostAdministration") ? (
            <>
              <SettingsSection title={t("settingsTabs.cleanup")}>
                <WorkspaceCleanupSettings serverId={serverId} />
                <ArtifactRetentionSettings serverId={serverId} />
              </SettingsSection>
              <MetadataGenerationPage serverId={serverId} />
            </>
          ) : null}
        </RetainedPanel>
      </View>
    </RetainedPanelActivity>
  );
}

function ArchiveMergedRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const change = useCallback(
    (next: boolean) => {
      void patchConfig({ autoArchiveAfterMerge: next }).catch((error) => {
        console.error("[HostWorkspacesPage] Failed to update auto-archive after merge", error);
        Alert.alert(
          "Unable to update workspaces",
          error instanceof Error ? error.message : String(error),
        );
      });
    },
    [patchConfig],
  );
  return (
    <SettingsRow
      label={t("settings.host.workspaces.archiveAfterMerge.label")}
      hint={t("settings.host.workspaces.archiveAfterMerge.description")}
    >
      <Switch
        value={config?.autoArchiveAfterMerge === true}
        onValueChange={change}
        accessibilityLabel={t("settings.host.workspaces.archiveAfterMerge.label")}
        testID="host-page-auto-archive-merged-workspaces-switch"
      />
    </SettingsRow>
  );
}
