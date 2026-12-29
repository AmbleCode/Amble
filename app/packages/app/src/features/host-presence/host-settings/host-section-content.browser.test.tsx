import { isValidElement } from "react";
import { describe, expect, it } from "vitest";
import { HostMcpPage, HostToolsAndPromptsPage } from "@/screens/settings/amble-host-pages";
import { HostPermissionsPage } from "@/screens/settings/permissions-page";
import { HostWorkspacesPage } from "@/screens/settings/workspaces-page";
import type { SettingsView } from "@/navigation/settings-navigation";
import type { HostSectionSlug } from "@/utils/host-routes";
import { hostDestinationSlug, renderAmbleHostSection } from "./host-section-content";

function view(section: HostSectionSlug): Extract<SettingsView, { kind: "host" }> {
  return { kind: "host", serverId: "s1", section };
}

function pageFor(section: HostSectionSlug) {
  const node = renderAmbleHostSection(view(section));
  return isValidElement(node) ? node.type : null;
}

describe("host section content", () => {
  it("opens Permissions and Workspaces as separate computer pages", () => {
    expect(pageFor("permissions")).toBe(HostPermissionsPage);
    expect(pageFor("workspaces")).toBe(HostWorkspacesPage);
    expect(hostDestinationSlug("permissions")).toBe("permissions");
    expect(hostDestinationSlug("workspaces")).toBe("workspaces");
  });

  it("opens the MCP tab for the MCP row", () => {
    expect(pageFor("mcp")).toBe(HostMcpPage);
    expect(hostDestinationSlug("mcp")).toBe("mcp");
  });

  it("keeps Tools & prompts and the former Amble Tools address on the tools page", () => {
    expect(pageFor("tools")).toBe(HostToolsAndPromptsPage);
    expect(pageFor("amble-tools")).toBe(HostToolsAndPromptsPage);
    expect(hostDestinationSlug("amble-tools")).toBe("tools");
  });
});
