import type { TFunction } from "i18next";
import type { HostSectionSlug, SettingsSectionSlug } from "@/utils/host-routes";
import type {
  SettingsSearchHost,
  SettingsSearchIndex,
  SettingsSearchResultIcon,
} from "./settings-search";
import {
  APP_SECTION_ROW_KEYS,
  APP_SECTION_ROW_KEYS_NATIVE_EXCLUDED,
  APP_SECTION_ROW_META,
  COMMAND_LINE_ROW_KEYS,
  DESKTOP_APP_ROW_KEYS,
  HOST_SECTION_ROW_KEYS,
  DESKTOP_BROWSER_ROW_KEYS,
} from "./settings-search-index";

interface SearchDestination {
  id: string;
  labelKey: string;
}

export interface BuildSettingsSearchIndexInput {
  t: TFunction;
  /** The Settings destinations that actually render on this device, in display order. */
  appDestinations: readonly SearchDestination[];
  /** The computer destinations that actually render for the selected computer. */
  hostDestinations: readonly SearchDestination[];
  hosts: readonly SettingsSearchHost[];
  /** The computer whose sections the search should reveal; null matches app sections and hosts only. */
  hostServerId?: string | null;
  isNative: boolean;
  isDesktopApp?: boolean;
  appScopeLabel: string;
  hostScopeLabel: string;
}

/**
 * AI & agents composes these pages as tabs. Each stays findable by its tab name and
 * opens the AI & agents page on that tab (the old slugs still resolve there).
 */
const AI_TAB_DESTINATIONS: readonly { id: HostSectionSlug; labelKey: string }[] = [
  { id: "model-connections", labelKey: "settings.aiAgents.tabs.connections" },
  { id: "providers", labelKey: "settings.aiAgents.tabs.agentSoftware" },
  { id: "omniroute", labelKey: "settings.aiAgents.tabs.routing" },
  { id: "usage", labelKey: "settings.aiAgents.tabs.usage" },
  { id: "tools", labelKey: "settings.hostSections.tools" },
  // Part of Tools & prompts; the slug opens that page.
  { id: "amble-tools", labelKey: "settings.ambleTools.title" },
];

/** Rows only the desktop app renders: its browser settings and the Open location choices. */
function desktopOnlyKeysToExclude(isDesktopApp?: boolean): readonly string[] {
  if (isDesktopApp) return [];
  return [
    ...DESKTOP_BROWSER_ROW_KEYS,
    ...DESKTOP_APP_ROW_KEYS,
    ...COMMAND_LINE_ROW_KEYS,
    ...(APP_SECTION_ROW_KEYS_NATIVE_EXCLUDED.chat ?? []),
  ];
}

function hasCopy(t: TFunction, key: string): boolean {
  const text = t(key);
  return typeof text === "string" && text.length > 0 && text !== key;
}

/** "Layout" was its own page; its controls are Chat & panes' Open location rows now. */
function layoutSearchTargets(input: BuildSettingsSearchIndexInput) {
  const chat = input.appDestinations.find((item) => item.id === "chat");
  if (!chat || input.isNative || !input.isDesktopApp) return [];
  const label = input.t(chat.labelKey);
  return [
    {
      kind: "app" as const,
      id: chat.id,
      label,
      matchText: input.t("settings.layout.openInSidePane.sources.explorerFiles.label"),
      path: `${input.appScopeLabel} > ${label}`,
      aliases: [input.t("settings.sections.layout")],
    },
  ];
}

/**
 * The context handoff switch on AI & agents > Usage. It matches its translated label, and
 * "handoff" in every language.
 */
function contextHandoffSearchTargets(input: BuildSettingsSearchIndexInput) {
  const serverId = input.hostServerId;
  if (!serverId || !input.hostDestinations.some((item) => item.id === "ai")) return [];
  const label = input.t("settings.aiAgents.tabs.usage");
  const host = input.hosts.find((item) => item.serverId === serverId)?.label;
  return [
    {
      kind: "host-section" as const,
      id: "usage",
      serverId,
      label,
      matchText: input.t("contextHandoffSetting.label"),
      path: [input.hostScopeLabel, host, label].filter(Boolean).join(" > "),
      aliases: ["handoff"],
    },
  ];
}

/**
 * Assemble the searchable Settings index from the destination metadata and the
 * row keys the sections own. Keys that have no copy in the active language are
 * dropped rather than shown as raw keys.
 */
export function buildSettingsSearchIndex(
  input: BuildSettingsSearchIndexInput,
): SettingsSearchIndex {
  const { t, isNative } = input;
  const desktopOnly = desktopOnlyKeysToExclude(input.isDesktopApp);
  const nativeExcluded = isNative ? APP_SECTION_ROW_KEYS_NATIVE_EXCLUDED : null;
  const rowTextBySection: Record<string, string[]> = {};
  const rowIconBySection: Record<string, Record<string, SettingsSearchResultIcon>> = {};
  const rowPathBySection: Record<string, Record<string, string>> = {};
  const hostRowTextBySection: Record<string, string[]> = {};

  for (const [sectionId, keys] of Object.entries(APP_SECTION_ROW_KEYS)) {
    const excluded = nativeExcluded?.[sectionId as SettingsSectionSlug] ?? [];
    const available = (keys ?? []).filter(
      (key) => !excluded.includes(key) && !desktopOnly.includes(key) && hasCopy(t, key),
    );
    rowTextBySection[sectionId] = available.map((key) => t(key));
    const meta = APP_SECTION_ROW_META[sectionId as SettingsSectionSlug] ?? {};
    const icons: Record<string, SettingsSearchResultIcon> = {};
    const paths: Record<string, string> = {};
    for (const key of available) {
      const entry = meta[key];
      if (!entry) continue;
      if (entry.icon) icons[t(key)] = entry.icon;
      if (entry.pathKey && hasCopy(t, entry.pathKey)) paths[t(key)] = t(entry.pathKey);
    }
    rowIconBySection[sectionId] = icons;
    rowPathBySection[sectionId] = paths;
  }
  for (const [sectionId, keys] of Object.entries(HOST_SECTION_ROW_KEYS)) {
    hostRowTextBySection[sectionId] = (keys ?? [])
      .filter((key) => hasCopy(t, key))
      .map((key) => t(key));
  }

  const skills = input.hostDestinations.some((item) => item.id === "explore")
    ? [{ id: "skills" as const, labelKey: "settings.host.skills.docs" }]
    : [];
  const hasAi = input.hostDestinations.some((item) => item.id === "ai");
  const hostDestinations: SearchDestination[] = [...input.hostDestinations, ...skills];
  if (hasAi) {
    for (const tab of AI_TAB_DESTINATIONS) {
      if (!hostDestinations.some((item) => item.id === tab.id)) hostDestinations.push(tab);
    }
  }

  return {
    targets: [...layoutSearchTargets(input), ...contextHandoffSearchTargets(input)],
    appSections: input.appDestinations.map((item) => ({ id: item.id, label: t(item.labelKey) })),
    hostSections: hostDestinations.map((item) => ({ id: item.id, label: t(item.labelKey) })),
    hosts: input.hosts.map((host) => ({ serverId: host.serverId, label: host.label })),
    hostServerId: input.hostServerId ?? undefined,
    hostRowTextBySection,
    rowTextBySection,
    rowIconBySection,
    rowPathBySection,
    appScopeLabel: input.appScopeLabel,
    hostScopeLabel: input.hostScopeLabel,
  };
}
