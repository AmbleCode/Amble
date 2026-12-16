import type { LucideIcon } from "lucide-react-native";
import {
  Bell,
  Blocks,
  Boxes,
  Bot,
  BotMessageSquare,
  Brain,
  Cloud,
  Container,
  Cpu,
  FlaskConical,
  FolderGit2,
  Gauge,
  Info,
  Keyboard,
  Mic,
  MonitorSmartphone,
  Network,
  PackageOpen,
  PanelLeft,
  Palette,
  PanelsTopLeft,
  Plug,
  Puzzle,
  QrCode,
  CreditCard,
  Route,
  Server,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  SquareTerminal,
  Store,
  UserRound,
  Wrench,
  Zap,
} from "lucide-react-native";
import type {
  HostSectionSlug as PaseoHostSectionSlug,
  SettingsSectionSlug as PaseoSettingsSectionSlug,
} from "@/utils/host-routes";

/**
 * Amble destinations whose routes the shared route table does not carry yet, so these are named
 * here until the Amble settings shell is composed back onto it.
 */
export type SettingsSectionSlug =
  | PaseoSettingsSectionSlug
  | "shared-apps"
  | "voice"
  | "layout"
  | "pair-device"
  | "dev-validation";
export type HostSectionSlug = PaseoHostSectionSlug | "permissions" | "orchestration";
import { isOrchestrationSettingsEntryEnabled } from "./orchestration-entry-gate";

/** Presentation gates only; the host remains the authorization boundary. */
export const SETTINGS_ACTION_PERMISSIONS = {
  devicePreferences: [],
  /**
   * This device's own recovery surface for a computer: Overview, connection
   * status, remote wake, reconnect, forget and re-pair. Never role-gated, so a
   * sleeping computer keeps its recovery actions for every grant, including an
   * unknown one. Administration inside these pages is gated separately.
   */
  computerRecovery: [],
  hostAdministration: ["daemon.manage"],
  projects: ["workspace.read", "workspace.write"],
} as const;
export type SettingsAction = keyof typeof SETTINGS_ACTION_PERMISSIONS;

/**
 * An unknown grant (no live handshake permissions and no cached level) is not
 * allowed: every action that requires a permission stays closed. Actions with
 * no requirement (device preferences, computer recovery) remain available.
 */
export function allowsSettingsAction(
  permissions: readonly string[] | null | undefined,
  action: SettingsAction,
): boolean {
  return SETTINGS_ACTION_PERMISSIONS[action].every((permission) =>
    permissions?.includes(permission),
  );
}

/** All aliases and deep links have an explicit owner; new destinations must choose one. */
export const HOST_SETTINGS_ACTIONS = {
  daemon: "computerRecovery",
  "service-connections": "hostAdministration",
  performance: "hostAdministration",
  permissions: "hostAdministration",
  devices: "computerRecovery",
  projects: "projects",
  workspaces: "hostAdministration",
  ai: "hostAdministration",
  tools: "hostAdministration",
  orchestration: "hostAdministration",
  "amble-tools": "hostAdministration",
  // Open to every grant: a Bot's tools and skills and this device's Bot backups live here. The
  // page shows the computer's own Bot settings only with hostAdministration.
  bots: "devicePreferences",
  skills: "hostAdministration",
  providers: "hostAdministration",
  "model-connections": "hostAdministration",
  omniroute: "hostAdministration",
  mcp: "hostAdministration",
  usage: "hostAdministration",
  terminals: "hostAdministration",
  memory: "hostAdministration",
  containers: "hostAdministration",
  plugins: "hostAdministration",
  addons: "hostAdministration",
  integrations: "hostAdministration",
  extensions: "hostAdministration",
  experiments: "devicePreferences",
  "remote-desktop": "computerRecovery",
  voice: "hostAdministration",
  "agent-profiles": "hostAdministration",
} as const satisfies Record<HostSectionSlug, SettingsAction>;

export function allowsHostSettingsDestination(
  permissions: readonly string[] | null | undefined,
  section: HostSectionSlug,
): boolean {
  return allowsSettingsAction(permissions, HOST_SETTINGS_ACTIONS[section]);
}

type SettingsAccessView =
  | { kind: "host"; section: HostSectionSlug }
  | { kind: "section"; section: SettingsSectionSlug }
  | { kind: "project" | "plugin" | "root" };

export function settingsViewAction(view: SettingsAccessView): SettingsAction | null {
  if (view.kind === "host") return HOST_SETTINGS_ACTIONS[view.section];
  if (view.kind === "project" || view.kind === "plugin") return "hostAdministration";
  // This device's preferences and account/subscription are independent of host grants.
  return null;
}

/**
 * The Settings destinations and the availability gates that decide which of them
 * render on this device. One owner for both the Settings rail and any other
 * surface that needs to name or find a Settings destination (the sidebar search
 * and its reveal paths), so adding a section cannot silently drop it from search.
 * Pure data and predicates: no React, no persistence, no host I/O.
 */
export interface SettingsDestinationItem {
  id: SettingsSectionSlug;
  labelKey: string;
  icon: LucideIcon;
  desktopOnly?: boolean;
  webOnly?: boolean;
  /** Dev-only surfaces. Filtered out of release builds by `isDev`. */
  devOnly?: boolean;
  /** Kept routable for legacy links while temporarily omitted from navigation. */
  navigationHidden?: boolean;
}

export const APP_SETTINGS_DESTINATIONS: SettingsDestinationItem[] = [
  { id: "account", labelKey: "settings.sections.account", icon: UserRound },
  { id: "billing", labelKey: "settings.sections.billing", icon: CreditCard },
  { id: "amble-cloud", labelKey: "ambleCloud.title", icon: Cloud },
  { id: "general", labelKey: "settings.sections.general", icon: Settings },
  {
    id: "voice",
    labelKey: "settings.sections.voice",
    icon: Mic,
    // Voice is a computer setting; /settings/voice redirects to the selected computer.
    navigationHidden: true,
  },
  { id: "appearance", labelKey: "settings.sections.appearance", icon: Palette },
  { id: "sidebar", labelKey: "settings.sections.sidebar", icon: PanelLeft },
  {
    id: "layout",
    labelKey: "settings.sections.layout",
    icon: PanelsTopLeft,
    desktopOnly: true,
    // Chat owns these controls; retain metadata for existing /settings/layout links.
    navigationHidden: true,
  },
  { id: "shortcuts", labelKey: "settings.sections.shortcuts", icon: Keyboard, desktopOnly: true },
  {
    id: "integrations",
    labelKey: "settings.sections.integrations",
    icon: Puzzle,
    // Keep /settings/integrations as a compatibility redirect to the selected computer.
    navigationHidden: true,
  },
  {
    id: "notifications",
    labelKey: "settings.sections.notifications",
    icon: Bell,
  },
  { id: "about", labelKey: "settings.sections.about", icon: Info },
  {
    id: "marketplace",
    labelKey: "settings.sections.marketplace",
    icon: Store,
    navigationHidden: true,
  },
  {
    id: "pair-device",
    labelKey: "settings.sections.pairDevice",
    icon: Smartphone,
  },
  {
    id: "dev-validation",
    labelKey: "settings.sections.validate",
    icon: FlaskConical,
    devOnly: true,
  },
];

export interface AppDestinationVisibility {
  isDesktopApp: boolean;
  isWeb: boolean;
  isDev: boolean;
  pairDeviceAvailable: boolean;
  hasHosts: boolean;
}

/** Existing Layout links select Chat, where open-location controls now live. */
export function canonicalAppSettingsSection(section: SettingsSectionSlug): SettingsSectionSlug {
  return section === "layout" ? "chat" : section;
}

export function visibleAppSettingsDestinations(
  input: AppDestinationVisibility,
): SettingsDestinationItem[] {
  return APP_SETTINGS_DESTINATIONS.filter(
    (item) =>
      !item.navigationHidden &&
      (!item.desktopOnly || input.isDesktopApp) &&
      (!item.webOnly || input.isWeb) &&
      (!item.devOnly || input.isDev) &&
      (item.id !== "pair-device" || (input.pairDeviceAvailable && !input.hasHosts)),
  );
}

export interface HostSettingsDestinationItem {
  id: HostSectionSlug;
  labelKey: string;
  icon: LucideIcon;
  /**
   * Legacy AI slugs still resolve as routes and compose the consolidated
   * AI & agents page, but the sidebar lists only the `ai` entry so the same
   * destination is not repeated as five rows.
   */
  sidebar?: boolean;
}

export const HOST_SETTINGS_DESTINATIONS: HostSettingsDestinationItem[] = [
  { id: "daemon", labelKey: "settings.hostSections.daemon", icon: Server },
  {
    id: "performance",
    labelKey: "settings.chatContinuity.performance",
    icon: Zap,
  },
  { id: "projects", labelKey: "settings.hostSections.projects", icon: FolderGit2 },
  {
    id: "service-connections",
    labelKey: "serviceConnections.title",
    icon: Plug,
    // Connections is listed once, at the former Integrations row. Both slugs
    // render the same page; this one keeps existing deep links working.
    sidebar: false,
  },
  // Capabilities are native; the route stays for legacy links but is not listed.
  {
    id: "permissions",
    labelKey: "settings.sections.permissions",
    icon: ShieldCheck,
    sidebar: false,
  },
  { id: "devices", labelKey: "devices.title", icon: QrCode },
  { id: "voice", labelKey: "settings.sections.voice", icon: Mic },
  { id: "ai", labelKey: "settings.aiAgents.title", icon: Cpu },
  { id: "bots", labelKey: "botsSettings.title", icon: BotMessageSquare },
  // Part of Tools & prompts; the slug stays so old links open it there.
  { id: "amble-tools", labelKey: "settings.ambleTools.title", icon: Wrench, sidebar: false },
  { id: "tools", labelKey: "settings.hostSections.tools", icon: Bot },
  { id: "orchestration", labelKey: "settings.host.orchestration.title", icon: Network },
  {
    id: "workspaces",
    labelKey: "settings.hostSections.workspaces",
    icon: FolderGit2,
    sidebar: false,
  },
  { id: "providers", labelKey: "settings.hostSections.providers", icon: Cpu, sidebar: false },
  {
    id: "model-connections",
    labelKey: "settings.aiAgents.tabs.connections",
    icon: Cpu,
    sidebar: false,
  },
  { id: "skills", labelKey: "settings.host.skills.docs", icon: Sparkles, sidebar: false },
  { id: "omniroute", labelKey: "settings.aiAgents.tabs.routing", icon: Route, sidebar: false },
  // MCP tools are part of Tools & prompts; the slug stays so old links open it there.
  { id: "mcp", labelKey: "settings.hostSections.tools", icon: Wrench, sidebar: false },
  { id: "usage", labelKey: "settings.hostSections.usage", icon: Gauge, sidebar: false },
  { id: "terminals", labelKey: "settings.hostSections.terminals", icon: SquareTerminal },
  { id: "memory", labelKey: "agentMemory.title", icon: Brain },
  { id: "containers", labelKey: "settings.hostSections.containers", icon: Container },
  { id: "plugins", labelKey: "settings.hostSections.plugins", icon: Blocks },
  // Add-ons are plugins in the gallery now; the slug stays so old links open Plugins.
  { id: "addons", labelKey: "settings.hostSections.addons", icon: Boxes, sidebar: false },
  { id: "integrations", labelKey: "serviceConnections.title", icon: Puzzle },
  { id: "extensions", labelKey: "settings.hostSections.extensions", icon: PackageOpen },
  // Retain the existing translation key in every locale after moving this destination.
  { id: "experiments", labelKey: "settings.aiAgents.tabs.experiments", icon: FlaskConical },
  {
    id: "remote-desktop",
    labelKey: "settings.hostSections.remoteDesktop",
    icon: MonitorSmartphone,
  },
];

export interface HostDestinationVisibility {
  permissions: readonly string[] | null | undefined;
  remoteDesktopAvailable: boolean;
  wholeDesktopAvailable: boolean;
  temporaryContainersAvailable: boolean;
  isNative: boolean;
  pairDeviceAvailable: boolean;
  /** New hosts present extensions inside Plugins and hide the duplicate row. */
  pluginKinds?: boolean;
  /** Experiments is listed only on development, profile and `-test` builds. */
  experimentsAvailable?: boolean;
}

export function visibleHostSettingsDestinations(
  input: HostDestinationVisibility,
): HostSettingsDestinationItem[] {
  return HOST_SETTINGS_DESTINATIONS.filter(
    (item) =>
      item.sidebar !== false &&
      (item.id !== "orchestration" || isOrchestrationSettingsEntryEnabled()) &&
      allowsHostSettingsDestination(input.permissions, item.id) &&
      (item.id !== "remote-desktop" ||
        input.remoteDesktopAvailable ||
        input.wholeDesktopAvailable) &&
      (item.id !== "containers" || input.temporaryContainersAvailable) &&
      (item.id !== "plugins" || !input.isNative) &&
      (item.id !== "experiments" || input.experimentsAvailable === true) &&
      (item.id !== "extensions" || input.isNative || !input.pluginKinds),
  );
}
