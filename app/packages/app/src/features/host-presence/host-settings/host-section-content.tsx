import type { ReactNode } from "react";
import type { SettingsView } from "@/navigation/settings-navigation";
import type { HostSectionSlug } from "@/utils/host-routes";
import { HostAiAgentsPage, aiAgentsTabForHostSection } from "@/screens/settings/ai-agents-page";
import {
  HostConnectionsServicesPage,
  HostExperimentsPage,
  HostTemporaryContainersPage,
  HostPerformancePage,
  HostMcpPage,
  HostToolsAndPromptsPage,
} from "@/screens/settings/amble-host-pages";
import { HostPermissionsPage } from "@/screens/settings/permissions-page";
import { HostWorkspacesPage } from "@/screens/settings/workspaces-page";
import { isExperimentsAvailable } from "@/screens/settings/experiments-availability";
import { hostRailSlug } from "@/screens/settings/task-groups";
import { ExplorePage } from "@/screens/settings/explore";
import { HostBotsAdminPage } from "@/screens/settings/bots-page-access";

/**
 * The rail destination a routed host section presents. Providers, Usage, Model connections,
 * Routing and the former Agents page are tabs of AI & agents; Amble Tools is part of Tools &
 * prompts, and the MCP Server with the saved MCP tools has its own MCP row.
 */
export function hostDestinationSlug(section: HostSectionSlug): HostSectionSlug {
  return aiAgentsTabForHostSection(section) ? "ai" : hostRailSlug(section);
}

/**
 * AI & agents tabs: Connections, Agent software (the former Agents page), Orchestration,
 * Routing and Usage. Their old slugs open the page on that tab.
 */
export function renderAiAgentsSection(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  const tab = aiAgentsTabForHostSection(view.section);
  if (!tab) return undefined;
  return <HostAiAgentsPage serverId={view.serverId} initialTab={tab} />;
}

export function renderAmbleHostSection(view: Extract<SettingsView, { kind: "host" }>): ReactNode {
  switch (view.section) {
    case "explore":
    case "skills":
    case "plugins":
    case "addons":
      return (
        <ExplorePage
          key={`${view.serverId}:${view.section}`}
          serverId={view.serverId}
          initialFilter={
            view.section === "skills" ? "skills" : view.section === "explore" ? "all" : "plugins"
          }
        />
      );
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
    case "permissions":
      return <HostPermissionsPage serverId={view.serverId} />;
    case "workspaces":
      return <HostWorkspacesPage serverId={view.serverId} />;
    case "performance":
      return <HostPerformancePage serverId={view.serverId} />;
    // The MCP row: the MCP Server, then the saved MCP tools.
    case "mcp":
      return <HostMcpPage serverId={view.serverId} />;
    // The Tools & prompts row, with the Amble Tools that were an AI & agents tab.
    case "tools":
    case "amble-tools":
      return <HostToolsAndPromptsPage serverId={view.serverId} />;
    default:
      return undefined;
  }
}
