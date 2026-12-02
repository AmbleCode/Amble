import type { ReactNode } from "react";
import type { SettingsView } from "@/navigation/settings-navigation";
import type { HostSectionSlug } from "@/utils/host-routes";
import { HostAiAgentsPage, aiAgentsTabForHostSection } from "@/screens/settings/ai-agents-page";
import {
  HostConnectionsServicesPage,
  HostExperimentsPage,
  HostExtensionsPage,
  HostTemporaryContainersPage,
  HostPerformancePage,
  HostToolsAndPromptsPage,
} from "@/screens/settings/amble-host-pages";
import { isExperimentsAvailable } from "@/screens/settings/experiments-availability";
import { hostRailSlug } from "@/screens/settings/task-groups";
import { PluginGalleryPage } from "@/plugins/gallery";
import { HostBotsAdminPage } from "@/screens/settings/bots-page-access";

/**
 * The rail destination a routed host section presents. Providers, Usage, Model connections,
 * Routing and the former Agents page are tabs of AI & agents; MCP tools and Amble Tools are part
 * of Tools & prompts.
 */
export function hostDestinationSlug(section: HostSectionSlug): HostSectionSlug {
  return aiAgentsTabForHostSection(section) ? "ai" : hostRailSlug(section);
}

/**
 * AI & agents tabs: Connections, Agent software (the former Agents page), Orchestration, Skills,
 * Routing and Usage. Their old slugs open the page on that tab.
 */
export function renderAiAgentsSection(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  const tab = aiAgentsTabForHostSection(view.section);
  if (!tab) return undefined;
  return <HostAiAgentsPage serverId={view.serverId} initialTab={tab} />;
}

export function renderAmbleHostSection(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  switch (view.section) {
    case "addons":
      return <PluginGalleryPage serverId={view.serverId} />;
    case "extensions":
      return <HostExtensionsPage serverId={view.serverId} />;
    case "containers":
      return <HostTemporaryContainersPage serverId={view.serverId} />;
    case "bots":
      return <HostBotsAdminPage serverId={view.serverId} />;
    case "experiments":
      // Official builds have no Experiments page; an old link shows Overview.
      return isExperimentsAvailable() ? (
        <HostExperimentsPage serverId={view.serverId} canManageHost />
      ) : undefined;
    case "integrations":
    case "service-connections":
      return <HostConnectionsServicesPage serverId={view.serverId} />;
    case "performance":
      return <HostPerformancePage serverId={view.serverId} />;
    // The Tools & prompts row, with the MCP tools and Amble Tools that were an AI & agents tab.
    case "tools":
    case "mcp":
    case "amble-tools":
      return <HostToolsAndPromptsPage serverId={view.serverId} />;
    default:
      return undefined;
  }
}
