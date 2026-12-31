import type { SettingsSectionSlug, HostSectionSlug } from "@/utils/host-routes";

export interface SettingsTaskGroup<T extends string> {
  /**
   * Stable identity for React keys and navigation. Never derived from the
   * translated label, so renaming a group in one language cannot remount the
   * settings list.
   */
  id: string;
  labelKey: string;
  ids: readonly T[];
}

/**
 * Rail order for the "This device" scope. Chat holds sending, editor, terminal, files and browser
 * settings, and Notifications holds permissions; their old links redirect there.
 */
export const APP_RAIL_ORDER: readonly SettingsSectionSlug[] = [
  "general",
  "watch",
  "hosts",
  "appearance",
  "sidebar",
  "chat",
  "notifications",
  "shortcuts",
];

/** Account services stay reachable without a connected computer. */
export const APP_RAIL_ACCOUNT_IDS: readonly SettingsSectionSlug[] = [
  "account",
  "billing",
  "amble-cloud",
];

/** Rail destinations that stay under the trailing Support group label. */
export const APP_RAIL_SUPPORT_IDS: readonly SettingsSectionSlug[] = ["about"];

/**
 * App destinations that are routable but intentionally absent from the rail.
 * `marketplace` was removed; its link redirects to the selected computer's Explore page.
 * `shared-chats` merged into the Shared page (`/viewer`); its link redirects there.
 * `integrations` is no longer a device row; its link redirects to the computer's Connections.
 */
export const APP_RAIL_HIDDEN_IDS: readonly SettingsSectionSlug[] = [
  "marketplace",
  "integrations",
  "shared-chats",
];

/**
 * Split available items into device preferences, account services and Support.
 * Items not present (platform/feature gated) are dropped.
 */
export function orderRailItems<T extends { id: string }>(
  items: readonly T[],
): { main: T[]; support: T[]; account: T[] } {
  const byId = new Map(items.map((item) => [item.id, item]));
  const pick = (ids: readonly string[]): T[] =>
    ids.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
  return {
    main: pick(APP_RAIL_ORDER),
    support: pick(APP_RAIL_SUPPORT_IDS),
    account: pick(APP_RAIL_ACCOUNT_IDS),
  };
}

/** Host settings grouped by concern. The host picker sits above them. */
export const HOST_TASK_GROUPS: readonly SettingsTaskGroup<HostSectionSlug>[] = [
  {
    id: "computer",
    labelKey: "settings.hostGroups.devices",
    ids: ["daemon", "permissions", "performance", "devices", "voice", "remote-desktop"],
  },
  {
    id: "work",
    labelKey: "settings.hostGroups.apps",
    // AI & agents composes Connections, Agent software, Orchestration, Routing and Usage, so the
    // legacy providers/usage/model-connections/omniroute slugs resolve there instead of a row.
    ids: ["projects", "workspaces", "containers", "ai", "bots", "tools", "mcp", "terminals"],
  },
  {
    id: "add-ons",
    labelKey: "settings.hostGroups.extensions",
    ids: ["integrations", "explore", "experiments"],
  },
];

/**
 * Host slugs that are routable but have no rail row of their own: they open another
 * destination's page. Keeps old deep links resolving after a row moved.
 */
export const HOST_SLUG_HOME: Readonly<Partial<Record<HostSectionSlug, HostSectionSlug>>> = {
  providers: "ai",
  // The profiles roster is its own page, reached from Agent software.
  "agent-profiles": "ai",
  skills: "explore",
  plugins: "explore",
  // Amble Tools is part of the Tools & prompts row. MCP has its own row.
  // The MCP Server tab's Paseo slug resolves to the MCP row through the legacy alias.
  "amble-tools": "tools",
  usage: "ai",
  "model-connections": "ai",
  omniroute: "ai",
  addons: "explore",
  "service-connections": "integrations",
  // Simulators moved into the Native preview; its link still opens that panel for a computer.
  simulators: "daemon",
};

/** The rail row that represents a routed host section. */
export function hostRailSlug(section: HostSectionSlug): HostSectionSlug {
  return HOST_SLUG_HOME[section] ?? section;
}

/**
 * A group heading is shown only when it does not repeat one of its own row
 * labels. A destination must present its name once, so a heading identical to a
 * row below it is redundant.
 */
export function shouldShowGroupLabel(label: string, itemLabels: readonly string[]): boolean {
  return !itemLabels.includes(label);
}

/** Group only available items; platform gates and original objects stay intact. */
export function groupSettingsItems<T extends { id: string }>(
  items: readonly T[],
  groups: readonly { id: string; labelKey: string; ids: readonly string[] }[],
) {
  return groups
    .map((group) => ({
      id: group.id,
      labelKey: group.labelKey,
      items: group.ids.flatMap((id) => items.filter((item) => item.id === id)),
    }))
    .filter((group) => group.items.length > 0);
}
