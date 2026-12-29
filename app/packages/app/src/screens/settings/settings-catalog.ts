// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComponentType } from "react";
import { Platform } from "react-native";
import Settings from "lucide-react-native/icons/settings";
import Palette from "lucide-react-native/icons/palette";
import Server from "lucide-react-native/icons/server";
import Network from "lucide-react-native/icons/network";
import Boxes from "lucide-react-native/icons/boxes";
import Gauge from "lucide-react-native/icons/gauge";
import Keyboard from "lucide-react-native/icons/keyboard";
import Info from "lucide-react-native/icons/info";
import Bell from "lucide-react-native/icons/bell";
import FolderOpen from "lucide-react-native/icons/folder-open";
import FolderGit2 from "lucide-react-native/icons/folder-git-2";
import SquareTerminal from "lucide-react-native/icons/square-terminal";
import Smartphone from "lucide-react-native/icons/smartphone";
import TabletSmartphone from "lucide-react-native/icons/tablet-smartphone";
import Monitor from "lucide-react-native/icons/monitor";
import Mic from "lucide-react-native/icons/mic";
import Blocks from "lucide-react-native/icons/blocks";
import Cloud from "lucide-react-native/icons/cloud";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import Container from "lucide-react-native/icons/container";
import PanelLeft from "lucide-react-native/icons/panel-left";
import MessageSquare from "lucide-react-native/icons/message-square";
import MessagesSquare from "lucide-react-native/icons/messages-square";
import Cpu from "lucide-react-native/icons/cpu";
import UserRound from "lucide-react-native/icons/user-round";
import Wrench from "lucide-react-native/icons/wrench";
import CreditCard from "lucide-react-native/icons/credit-card";
import Layers from "lucide-react-native/icons/layers";
import Laptop from "lucide-react-native/icons/laptop";
import Sparkles from "lucide-react-native/icons/sparkles";
import Watch from "lucide-react-native/icons/watch";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import BotMessageSquare from "lucide-react-native/icons/bot-message-square";
import Cable from "lucide-react-native/icons/cable";
import type { HostSectionSlug, SettingsSectionSlug } from "@/utils/host-routes";
import { isWeb } from "@/constants/platform";
import { isSectionListed } from "./section-availability";

export interface SidebarSectionItem {
  id: SettingsSectionSlug;
  labelKey: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  desktopOnly?: boolean;
  webOnly?: boolean;
  hardwareKeyboardOnly?: boolean;
  /** Listed only where the optional Apple Watch companion module is present. */
  requiresWatchCompanion?: boolean;
}

export const SIDEBAR_SECTION_ITEMS: SidebarSectionItem[] = [
  {
    id: "account",
    labelKey: "settings.sections.account",
    icon: UserRound,
  },
  {
    id: "billing",
    labelKey: "settings.sections.billing",
    icon: CreditCard,
  },
  {
    id: "amble-cloud",
    labelKey: "ambleCloud.title",
    icon: Cloud,
  },
  { id: "general", labelKey: "settings.sections.general", icon: Settings },
  {
    id: "watch",
    labelKey: Platform.OS === "android" ? "watchCompanion.wearTitle" : "settings.sections.watch",
    icon: Watch,
    requiresWatchCompanion: true,
  },
  { id: "hosts", labelKey: "settings.sections.hosts", icon: Laptop },
  {
    id: "appearance",
    labelKey: "settings.sections.appearance",
    icon: Palette,
  },
  {
    id: "sidebar",
    labelKey: "settings.sections.sidebar",
    icon: PanelLeft,
  },
  { id: "chat", labelKey: "settings.sections.chatAndPanes", icon: MessageSquare },
  {
    id: "shared-chats",
    labelKey: "sharedChat.sectionTitle",
    icon: MessagesSquare,
  },
  {
    id: "shortcuts",
    labelKey: "settings.sections.shortcuts",
    icon: Keyboard,
    hardwareKeyboardOnly: true,
  },
  {
    id: "notifications",
    labelKey: "settings.sections.notifications",
    icon: Bell,
  },
  { id: "about", labelKey: "settings.sections.about", icon: Info },
];

export function isSectionAvailable(
  item: SidebarSectionItem,
  isDesktopApp: boolean,
  hardwareKeyboardPresent: boolean,
  watchCompanionAvailable: boolean,
): boolean {
  return isSectionListed(item, {
    isDesktopApp,
    isWeb,
    hardwareKeyboardPresent,
    watchCompanionAvailable,
  });
}

export interface HostSectionItem {
  id: HostSectionSlug;
  labelKey: string;
  icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
}

export const HOST_SECTION_ITEMS: HostSectionItem[] = [
  { id: "ai", labelKey: "settings.aiAgents.title", icon: Cpu },
  { id: "bots", labelKey: "botsSettings.title", icon: BotMessageSquare },
  { id: "providers", labelKey: "settings.hostSections.providers", icon: Boxes },
  { id: "agent-profiles", labelKey: "settings.hostSections.agentProfiles", icon: Layers },
  { id: "tools", labelKey: "settings.hostSections.tools", icon: Sparkles },
  { id: "mcp", labelKey: "mcpServer.title", icon: Cable },
  { id: "projects", labelKey: "settings.projects", icon: FolderOpen },
  { id: "workspaces", labelKey: "settings.hostSections.workspaces", icon: FolderGit2 },
  { id: "voice", labelKey: "settings.hostSections.voice", icon: Mic },
  { id: "usage", labelKey: "settings.hostSections.usage", icon: Gauge },
  { id: "terminals", labelKey: "settings.hostSections.terminals", icon: SquareTerminal },
  { id: "plugins", labelKey: "settings.hostSections.plugins", icon: Blocks },
  { id: "amble-tools", labelKey: "settings.ambleTools.title", icon: Wrench },
  { id: "containers", labelKey: "settings.hostSections.containers", icon: Container },
  { id: "experiments", labelKey: "settings.aiAgents.tabs.experiments", icon: FlaskConical },
  { id: "integrations", labelKey: "settings.hostSections.connections", icon: Network },
  { id: "permissions", labelKey: "settings.sections.permissions", icon: ShieldCheck },
  { id: "performance", labelKey: "settings.hostSections.performance", icon: Gauge },
  { id: "remote-desktop", labelKey: "workspace.tabs.fallback.remoteDesktop", icon: Monitor },
  { id: "devices", labelKey: "devices.title", icon: Smartphone },
  { id: "daemon", labelKey: "settings.hostSections.daemon", icon: Server },
];

/**
 * Computer pages with no sidebar row of their own, reached by search and by their link. Simulators
 * lives in the Native preview; this opens the same panel for a computer.
 */
export const HOST_SHORTCUT_ITEMS: HostSectionItem[] = [
  { id: "simulators", labelKey: "simulators.title", icon: TabletSmartphone },
];
