import { useHostMayHaveFeature } from "@/features/host-presence/update-notices";
import { useCallback, useMemo } from "react";
import { useRouter } from "expo-router";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { CONTAINERS_PLUGIN_ID, useHostSidebarScreens } from "@/plugins/host-sidebar";
import { PluginSettingsContent } from "@/plugins/settings";
import { useHostFeature } from "@/runtime/host-features";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SkillCatalogSection, SkillLibrarySection } from "@/agent-skills";
import { SkillProposalsSection } from "@/features/agent-learning/skill-proposals";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { ChatPerformanceSettings } from "@/features/conversations/context-handoff";
import { HostPreviewIdleSettings } from "@/features/preview-lifecycle/preview-idle";
import { McpToolsSection } from "@/features/mcp/mcp-servers";
import { McpServerSettings } from "@/mcp-server";
import { PairedDevicesPage, RemoteAppAccessSection } from "@/features/pairing/pair-device";
import {
  ServiceConnectionsPage,
  ToolSetupSection,
} from "@/features/connections/service-connections";
import { ComparisonExperimentsSection } from "@/features/agent-session/compare-implementations";
import { SandboxToolsSettingsSection } from "@/features/safety/sandbox-tools";
import { HarnessExperimentsSection } from "@/features/providers/harness-experiments";
import { TemporaryContainersPage } from "@/features/cloud/temporary-containers";
import {
  HostAgentRuntimeSection,
  HostDevicesPage,
  HostToolsPage,
} from "@/screens/settings/host-page";
import { ComputerAccessSection } from "@/screens/settings/computer-access-section";
import { AgentSkillsSection } from "@/agent-skills";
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
          <ComputerAccessSection serverId={serverId} />
          <PairedDevicesPage serverId={serverId} />
          {isLocalDaemon ? null : <RemoteAppAccessSection serverId={serverId} />}
        </SettingsAccess>
      ) : null}
    </HostDevicesPage>
  );
}

/**
 * Tools & prompts: instructions and the Amble tools switch, then sandboxed tools. The
 * `amble-tools` slug opens this page so saved links still land here.
 */
export function HostToolsAndPromptsPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <>
      <HostToolsPage serverId={serverId} />
      <SandboxToolsSettingsSection serverId={serverId} />
    </>
  );
}

/**
 * The MCP tab. Amble's MCP Server comes first (the server, its URLs, access and setup guides),
 * then Amble's own MCP sections built on it: the saved MCP tools agents on this computer can
 * use, with their connection test. The `mcp` and `mcp-server` slugs open this page.
 */
export function HostMcpPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <McpServerSettings serverId={serverId}>
      <View style={settingsStyles.section}>
        <McpToolsSection serverId={serverId} />
      </View>
    </McpServerSettings>
  );
}

export function HostAgentSkillsPage({ serverId }: { serverId: string }) {
  const host = useHostProfile(serverId);
  if (!host) return <HostNotFound />;
  return (
    <View style={settingsStyles.section}>
      {/* First, because it shows only while something waits and the library below is long. */}
      <SkillProposalsSection serverId={serverId} />
      <SkillLibrarySection serverId={serverId} computerName={hostDisplayName(host)} />
      <SkillCatalogSection serverId={serverId} computerName={hostDisplayName(host)} />
      <AgentSkillsSection serverId={serverId} />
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
      <HostAgentRuntimeSection serverId={serverId} />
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
  return <HostContainers serverId={serverId} />;
}

/**
 * A computer on an older version, and any computer this app cannot ask, keeps the built-in page.
 * A newer computer gets Containers from its plugin, so without it the page offers the install.
 */
function HostContainers({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const fromPlugin = useHostFeature(serverId, "containersPlugin");
  const screen = useHostSidebarScreens(serverId).find(
    (item) => item.pluginId === CONTAINERS_PLUGIN_ID,
  );
  const openPlugins = useCallback(
    () => router.push(buildSettingsHostSectionRoute(serverId, "plugins")),
    [router, serverId],
  );
  if (!fromPlugin) return <TemporaryContainersPage serverId={serverId} />;
  if (screen) {
    return (
      <PluginSettingsContent
        serverId={serverId}
        pluginId={screen.pluginId}
        screenId={screen.screenId}
      />
    );
  }
  return (
    <SettingsCard>
      <SettingsDetailRow
        label={t("settings.host.containersPlugin")}
        hint={t("settings.host.containersPluginHint")}
        onPress={openPlugins}
        testID="containers-install-plugin"
      />
    </SettingsCard>
  );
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
