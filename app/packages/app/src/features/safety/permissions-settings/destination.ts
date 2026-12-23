import type { SettingsRevealRequest } from "@/screens/settings/settings-reveal";
import { buildSettingsHostSectionRoute, type HostSectionSlug } from "@/utils/host-routes";

/** The cross-computer permissions Tools & prompts renders, in order. */
export const CROSS_COMPUTER_CAPABILITIES = ["models", "orchestration", "files"] as const;
export type CrossComputerCapability = (typeof CROSS_COMPUTER_CAPABILITIES)[number];

/** The Tools & prompts row. The older `amble-tools` route opens the same page. Saved MCP tools moved to the MCP row (`mcp`). */
export const PERMISSIONS_SECTION: HostSectionSlug = "tools";

const ANCHOR_PREFIX = "host-remote-access-";

/** The testID of the permission row that owns this capability. */
export function permissionAnchor(capability: CrossComputerCapability): string {
  return `${ANCHOR_PREFIX}${capability}`;
}

export function isPermissionAnchor(anchor: string | undefined): boolean {
  return CROSS_COMPUTER_CAPABILITIES.some((capability) => permissionAnchor(capability) === anchor);
}

export function permissionDestination(
  serverId: string,
  capability: CrossComputerCapability,
): { route: ReturnType<typeof buildSettingsHostSectionRoute>; reveal: SettingsRevealRequest } {
  return {
    route: buildSettingsHostSectionRoute(serverId, PERMISSIONS_SECTION),
    reveal: {
      kind: "host-section",
      serverId,
      section: PERMISSIONS_SECTION,
      anchor: permissionAnchor(capability),
    },
  };
}
