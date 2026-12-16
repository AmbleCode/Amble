import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SkillCatalogSection, SkillLibrarySection } from "@/agent-skills";
import { SkillProposalsSection } from "@/features/agent-learning/skill-proposals";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { ChatPerformanceSettings } from "@/features/conversations/context-handoff";
import { HostPreviewIdleSettings } from "@/features/preview-lifecycle/preview-idle";
import { McpToolsSection } from "@/features/mcp/mcp-servers";
import { PairedDevicesPage, RemoteAppAccessSection } from "@/features/pairing/pair-device";
import {
  ServiceConnectionsPage,
  ToolSetupSection,
} from "@/features/connections/service-connections";
import { ComparisonExperimentsSection } from "@/features/agent-session/compare-implementations";
import { ExtensionsSection } from "@/features/plugin-inventory/extensions";
import { SandboxToolsSettingsSection } from "@/features/safety/sandbox-tools";
import { HarnessExperimentsSection } from "@/features/providers/harness-experiments";
import { AutoRestartSection } from "@/features/routing/auto-restart";
import { TemporaryContainersPage } from "@/features/cloud/temporary-containers";
import { isNative } from "@/constants/platform";
import { useHostFeature } from "@/runtime/host-features";
import { PluginGalleryPage } from "@/plugins/gallery";
import { HostAmbleToolsSection } from "@/screens/settings/amble-tools-page";
import { HostDevicesPage, HostToolsPage } from "@/screens/settings/host-page";
import { SettingsAccess, useSettingsPermissions } from "@/screens/settings/settings-access";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { hostDisplayName } from "@/types/host-connection";

function useHostProfile(serverId: string) {
  const hosts = useHosts();
  return hosts.find((candidate) => candidate.serverId === serverId) ?? null;
}

function HostNotFound() {
  const { t } = useTranslation();
  return (
    <View style={settingsStyles.card}>
      <View style={settingsStyles.row}>
        <Text style={settingsStyles.rowHint}>{t("settings.host.notFound")}</Text>
      </View>
    </View>
  );
}

/**
 * Devices: the ways to connect, then the device list, grants and revocation. The list is
 * administration, so it mounts only for a viewer who holds it; the host still authorizes each write.
 */
export function HostPairDeviceAdminPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  const isLocalDaemon = useIsLocalDaemon(serverId);
  const permissions = useSettingsPermissions(serverId);
  return (
    <HostDevicesPage serverId={serverId}>
      {host ? (
        <SettingsAccess permissions={permissions} action="hostAdministration">
          <PairedDevicesPage serverId={serverId} />
          {isLocalDaemon ? null : <RemoteAppAccessSection serverId={serverId} />}
        </SettingsAccess>
      ) : null}
    </HostDevicesPage>
  );
}

/**
 * Tools & prompts, read top to bottom in the order the controls relate to each other:
 *
 * 1. Agent configuration — Instructions, Agent tools and Skills (`HostToolsPage`).
 * 2. Saved tools — MCP servers with their connection test (`McpToolsSection`).
 * 3. Amble Tools — cross-computer access, browser profile, computer use, continuity,
 *    AG-UI providers and Metadata generation.
 * 4. Usage limits — Auto Restart, which continues a chat after a usage limit rather than
 *    changing what the agent can use, so it stays last instead of splitting the tools.
 *
 * Each owner keeps its state and authority. The `mcp` and `amble-tools` slugs open this page so
 * saved links and permission reveals still land here.
 */
export function HostToolsAndPromptsPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <>
      <HostToolsPage serverId={serverId} />
      <View style={settingsStyles.section}>
        <McpToolsSection serverId={serverId} />
        <HostAmbleToolsSection serverId={serverId} />
        <SandboxToolsSettingsSection serverId={serverId} />
        <AutoRestartSection serverId={serverId} />
      </View>
    </>
  );
}

export function HostAgentSkillsPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <View style={settingsStyles.section}>
      <SkillLibrarySection serverId={serverId} computerName={hostDisplayName(host)} />
      <SkillCatalogSection serverId={serverId} computerName={hostDisplayName(host)} />
      <SkillProposalsSection serverId={serverId} />
    </View>
  );
}

/**
 * Chat archiving, visible-chat loading, idle unload and Preview idle time limits change how this
 * computer runs.
 */
export function HostPerformancePage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <>
      <ChatPerformanceSettings serverId={serverId} heading={false} />
      <HostPreviewIdleSettings serverId={serverId} />
    </>
  );
}

export function HostConnectionsServicesPage({
  serverId,
  focused = true,
}: {
  serverId: string;
  focused?: boolean;
}) {
  const setup = useMemo(
    () => <ToolSetupSection key={`setup:${serverId}`} serverId={serverId} />,
    [serverId],
  );
  return (
    <PanelVisibilityProvider visible={focused}>
      <ServiceConnectionsPage key={serverId} serverId={serverId} setup={setup} />
    </PanelVisibilityProvider>
  );
}

/**
 * The legacy Extensions address stays valid. New hosts land on the Plugins gallery;
 * older hosts keep the read-only catalogue.
 */
export function HostExtensionsPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  const unified = useHostFeature(serverId, "pluginKinds") && !isNative;
  if (!host) return <HostNotFound />;
  if (unified) return <PluginGalleryPage serverId={serverId} />;
  return <ExtensionsSection heading={false} serverId={serverId} />;
}

export function HostTemporaryContainersPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const host = useHostProfile(serverId);
  const supported = useHostMayHaveFeature(serverId, "temporaryContainers");
  if (!host) return <HostNotFound />;
  if (!supported) {
    // Truthful unavailable state: an older host has no container service to ask.
    return (
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <Text style={settingsStyles.rowHint}>{t("settings.host.containersUnavailable")}</Text>
        </View>
      </View>
    );
  }
  return <TemporaryContainersPage serverId={serverId} />;
}

export function HostExperimentsPage({
  serverId,
  canManageHost,
  focused = true,
}: {
  serverId: string;
  canManageHost: boolean;
  focused?: boolean;
}) {
  return (
    <>
      <ComparisonExperimentsSection />
      {canManageHost ? (
        <PanelVisibilityProvider visible={focused}>
          <HarnessExperimentsSection serverId={serverId} />
        </PanelVisibilityProvider>
      ) : null}
    </>
  );
}
