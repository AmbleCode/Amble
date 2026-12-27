import { useRef, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard } from "@/components/settings";
import { BrowserPressGuardSettingsSection } from "@/features/browser-access/browser-press-guard";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { BotTakeoverSetting } from "@/features/agent-session/bots/computer";
import { AgUiProvidersSection } from "@/features/providers/ag-ui-settings";
import { ContextHandoffSettings } from "@/features/conversations/context-handoff";
import { ArtifactRetentionSettings } from "@/features/agent-session/agent-artifacts";
import { ComputerUseSettingsSection } from "@/features/safety/computer-use";
import { WorkOnThisComputerSettingsSection } from "@/features/work-on-this-computer";
import { AgentRemoteDesktopSetting } from "@/features/remote-desktop/agent-remote-desktop/setting";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import {
  CROSS_COMPUTER_CAPABILITIES,
  usePermissionReveal,
} from "@/features/safety/permissions-settings";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { RealBrowserProfileCard } from "./real-browser-profile-card";
import { ScreenAskCard } from "./screen-ask-card";
import { MetadataGenerationPage } from "./metadata-generation-page";

function pressGuardCard(rows: ReactNode) {
  return rows ? (
    <View style={settingsStyles.section}>
      <SettingsCard testID="amble-tools-press-guard">{rows}</SettingsCard>
    </View>
  ) : null;
}

/**
 * The Amble Tools part of Tools & prompts: cross-computer access switches and tool setup. Agent
 * instructions, the Amble tools switch, browser tools and skills are the rows above it on the
 * same page. Other feature owners retain configuration and authority; this only composes their
 * sections.
 */
export function HostAmbleToolsSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHosts().find((candidate) => candidate.serverId === serverId);
  const isConnected = useHostRuntimeIsConnected(serverId);
  const visible = usePanelVisible();
  const scope = useRef<View>(null);
  usePermissionReveal(serverId, visible, scope);
  if (!host) return null;
  return (
    <RetainedPanelActivity active={visible}>
      <View ref={scope} testID="amble-tools-settings-page">
        <SettingsSection title={t("settings.ambleTools.title")}>
          <Text style={settingsStyles.rowHint}>{t("settings.ambleTools.description")}</Text>
        </SettingsSection>
        {!isConnected ? (
          <View style={settingsStyles.section} testID="amble-tools-offline">
            <Text style={settingsStyles.rowHint}>{t("settings.host.agents.unavailable")}</Text>
          </View>
        ) : null}
        <View key={serverId}>
          <HostRemoteAccessPolicy
            serverId={serverId}
            hostLabel={host.label ?? "This computer"}
            capabilities={CROSS_COMPUTER_CAPABILITIES}
          />
          <View style={settingsStyles.section}>
            <RealBrowserProfileCard />
          </View>
          <View style={settingsStyles.section}>
            <ScreenAskCard />
          </View>
          <WorkOnThisComputerSettingsSection serverId={serverId} />
          <View style={settingsStyles.section}>
            <ComputerUseSettingsSection serverId={serverId} />
          </View>
          <BrowserPressGuardSettingsSection serverId={serverId} renderRows={pressGuardCard} />
          <AgentRemoteDesktopSetting serverId={serverId} />
          <BotTakeoverSetting serverId={serverId} />
          <ContextHandoffSettings serverId={serverId} />
          <ArtifactRetentionSettings serverId={serverId} />
          <AgUiProvidersSection serverId={serverId} />
          <RetainedPanel active={isConnected} testID="amble-tools-metadata">
            <MetadataGenerationPage serverId={serverId} />
          </RetainedPanel>
        </View>
      </View>
    </RetainedPanelActivity>
  );
}
