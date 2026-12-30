import { useRef } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { SettingsCard, SettingsSection } from "@/components/settings";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { BotTakeoverSetting } from "@/features/agent-session/bots/computer";
import { AgentProtectionsSettingsSection } from "@/features/safety/agent-protections";
import { ComputerUseSettingsSection } from "@/features/safety/computer-use";
import {
  CROSS_COMPUTER_CAPABILITIES,
  usePermissionReveal,
} from "@/features/safety/permissions-settings";
import { ToolApprovalRulesSettingsSection } from "@/features/safety/tool-approval-rules";
import { AgentRemoteDesktopSetting } from "@/features/remote-desktop/agent-remote-desktop/setting";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import { WorkOnThisComputerSettingsSection } from "@/features/work-on-this-computer";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { CodeSafetyWarningsRow } from "./code-safety-warnings-row";
import { HostPermissionOptionsCard } from "./host-permission-options";
import { useSettingsPermissions } from "./settings-access";
import { allowsSettingsAction } from "./settings-destinations";

/**
 * Permissions: what agents and other people and computers may do on this computer. Every owner
 * keeps its own gate, saving and authorization; this page only composes their rows.
 */
export function HostPermissionsPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  const permissions = useSettingsPermissions(serverId);
  const administers = allowsSettingsAction(permissions, "hostAdministration");
  const { config } = useDaemonConfig(serverId);
  const visible = usePanelVisible();
  const scope = useRef<View>(null);
  usePermissionReveal(serverId, visible, scope);
  if (!host) return null;
  return (
    <RetainedPanelActivity active={visible}>
      <View key={serverId} ref={scope} testID="host-permissions-page">
        <HostPermissionOptionsCard serverId={serverId} />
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
          <>
            <SettingsSection title={t("settingsTabs.agentControl")}>
              <ComputerUseSettingsSection serverId={serverId} />
              <AgentRemoteDesktopSetting serverId={serverId} />
              <BotTakeoverSetting serverId={serverId} />
              <WorkOnThisComputerSettingsSection serverId={serverId} />
            </SettingsSection>
            <HostRemoteAccessPolicy
              serverId={serverId}
              hostLabel={host.label ?? "This computer"}
              capabilities={CROSS_COMPUTER_CAPABILITIES}
            />
          </>
        ) : null}
      </View>
    </RetainedPanelActivity>
  );
}
