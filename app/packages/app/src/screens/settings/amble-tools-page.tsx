import { useCallback, useRef } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { AgUiProvidersSection } from "@/features/providers/ag-ui-settings";
import { ContextHandoffSettings } from "@/features/conversations/context-handoff";
import { ArtifactRetentionSettings } from "@/features/agent-session/agent-artifacts";
import { ComputerUseSettingsSection } from "@/features/safety/computer-use";
import { HostRemoteAccessPolicy } from "@/features/remote-routes/host-remote-access-policy";
import {
  CROSS_COMPUTER_CAPABILITIES,
  usePermissionReveal,
} from "@/features/safety/permissions-settings";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHosts, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { buildSettingsHostSectionRoute, type HostSectionSlug } from "@/utils/host-routes";
import { RealBrowserProfileCard } from "./real-browser-profile-card";
import { ScreenAskCard } from "./screen-ask-card";
import { MetadataGenerationPage } from "./metadata-generation-page";

const RELATED_TOOLS = [
  ["skills", "settings.hostSections.skills"],
  ["terminals", "settings.hostSections.terminals"],
] as const;

function ToolSettingsLink({
  serverId,
  section,
  labelKey,
}: {
  serverId: string;
  section: HostSectionSlug;
  labelKey: string;
}) {
  const { t } = useTranslation();
  const open = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, section)),
    [serverId, section],
  );
  return (
    <SettingsRow label={t(labelKey)}>
      <Button
        variant="outline"
        size="sm"
        onPress={open}
        accessibilityLabel={t(labelKey)}
        testID={`amble-tools-open-${section}`}
      >
        {t("settings.ambleTools.open")}
      </Button>
    </SettingsRow>
  );
}

/**
 * The Amble Tools part of Tools & prompts: cross-computer access switches and tool setup. Agent
 * instructions, the Amble tools switch, browser tools and skills are the rows above it on the
 * same page. Other feature owners retain configuration and authority; this only composes their
 * sections and links to the dedicated pages.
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
          <View style={settingsStyles.section}>
            <ComputerUseSettingsSection serverId={serverId} />
          </View>
          <ContextHandoffSettings serverId={serverId} />
          <ArtifactRetentionSettings serverId={serverId} />
          <AgUiProvidersSection serverId={serverId} />
          <RetainedPanel active={isConnected} testID="amble-tools-metadata">
            <MetadataGenerationPage serverId={serverId} />
          </RetainedPanel>
        </View>
        <SettingsSection title={t("settings.ambleTools.relatedSettings")}>
          <SettingsCard>
            {RELATED_TOOLS.map(([section, labelKey]) => (
              <ToolSettingsLink
                key={section}
                serverId={serverId}
                section={section}
                labelKey={labelKey}
              />
            ))}
          </SettingsCard>
        </SettingsSection>
      </View>
    </RetainedPanelActivity>
  );
}
