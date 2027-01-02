import { useCallback } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { SettingsCard, SettingsDetailRow, SettingsSection } from "@/components/settings";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { AmblePermissionsSettingsSection } from "@/features/safety/amble-permissions";
import { AgentProtectionsSettingsSection } from "@/features/safety/agent-protections";
import { ComputerUseSettingsSection } from "@/features/safety/computer-use";
import { ToolApprovalRulesSettingsSection } from "@/features/safety/tool-approval-rules";
import { AgentRemoteDesktopSetting } from "@/features/remote-desktop/agent-remote-desktop/setting";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { CodeSafetyWarningsRow } from "./code-safety-warnings-row";
import { WebPageTextLabelRow } from "./web-page-text-label-row";
import { HostPermissionOptionsCard } from "./host-permission-options";
import { useSettingsPermissions } from "./settings-access";
import { allowsSettingsAction } from "./settings-destinations";

/**
 * Permissions: what agents may do on this computer. Every owner keeps its own gate, saving and
 * authorization; this page only composes their rows. Access from other computers is on Devices.
 */
export function HostPermissionsPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const known = useHosts().some((candidate) => candidate.serverId === serverId);
  const permissions = useSettingsPermissions(serverId);
  const administers = allowsSettingsAction(permissions, "hostAdministration");
  const { config } = useDaemonConfig(serverId);
  const visible = usePanelVisible();
  // Per-Bot computer use and Bot take-over live in Settings > Bots; this only opens it.
  const openBotSettings = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "bots")),
    [serverId],
  );
  if (!known) return null;
  return (
    <RetainedPanelActivity active={visible}>
      <View key={serverId} testID="host-permissions-page">
        <AmblePermissionsSettingsSection serverId={serverId} />
        <HostPermissionOptionsCard serverId={serverId} />
        {config?.labelPageText !== undefined ? (
          <View style={settingsStyles.section}>
            <SettingsCard>
              <WebPageTextLabelRow serverId={serverId} />
            </SettingsCard>
          </View>
        ) : null}
        {config?.codeWarnings !== undefined ? (
          <View style={settingsStyles.section}>
            <SettingsCard>
              <CodeSafetyWarningsRow serverId={serverId} />
            </SettingsCard>
          </View>
        ) : null}
        <ToolApprovalRulesSettingsSection serverId={serverId} />
        <AgentProtectionsSettingsSection serverId={serverId} />
        {administers ? (
          <SettingsSection title={t("settingsTabs.agentControl")}>
            <ComputerUseSettingsSection serverId={serverId} />
            <AgentRemoteDesktopSetting serverId={serverId} />
            <SettingsCard>
              <SettingsDetailRow
                label={t("settingsTabs.botPermissions")}
                onPress={openBotSettings}
                testID="permissions-open-bot-settings"
              />
            </SettingsCard>
          </SettingsSection>
        ) : null}
      </View>
    </RetainedPanelActivity>
  );
}
