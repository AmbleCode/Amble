import { router } from "expo-router";
import Archive from "lucide-react-native/icons/archive";
import Blocks from "lucide-react-native/icons/blocks";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import Import from "lucide-react-native/icons/import";
import UserRound from "lucide-react-native/icons/user-round";
import type { LucideIcon } from "lucide-react-native";
import Monitor from "lucide-react-native/icons/monitor";
import Server from "lucide-react-native/icons/server";
import { useCallback, useMemo, useRef, useState, type ComponentProps, type RefObject } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { QuickAccessComputers } from "@/components/quick-access/computers-button";
import { QUICK_ACCESS_PLUGIN_IDS } from "@/components/quick-access/layout";
import { useQuickAccessDestinations } from "@/components/quick-access/use-quick-access-destinations";
import { FooterIconButton } from "@/components/sidebar/sidebar-footer-icon-button";
import { HostsPage } from "@/components/sidebar/sidebar-footer-overflow-menu";
import { SidebarHelpMenu, SidebarHelpMenuItems } from "@/components/sidebar/sidebar-help-menu";
import { SidebarHostPicker } from "@/components/sidebar/sidebar-host-picker";
import type { SidebarNavAction } from "@/components/sidebar/use-sidebar-nav-actions";
import { DensityIcon } from "@/components/ui/density-icon";
import { DropdownMenuItem, DropdownMenuSubTrigger } from "@/components/ui/dropdown-menu";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import { builtinSidebarNavIcon, footerIconKey, useSidebarNavItems } from "@/sidebar-nav";
import { useHosts } from "@/runtime/host-runtime";
import { useKeyboardShortcutsStore } from "@/stores/keyboard-shortcuts-store";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import { usePreferredComputer } from "@/stores/preferred-computer-store";
import { useOpenSidebarUsage } from "@/usage/sidebar-item";
import { useUsageInSidebar } from "@/usage/in-sidebar";
import { buildSettingsHostSectionRoute, buildSettingsSectionRoute } from "@/utils/host-routes";
import type { SidebarIconEntry } from "./entry";
import { useSidebarItemsNeedingRows } from "./item-rows";

export interface SidebarIconHostActions {
  onAddHost: () => void;
  onManageHosts: () => void;
  onOpenHostSettings: (serverId: string) => void;
  /** The phone's sidebar owns the import sheet, so it hands the command in. */
  onImportSession?: () => void;
}

/**
 * Which sidebar the row is in: the wide one that lists everything, the wide one beside the Quick
 * Access Bar (which keeps only its plugins), or the phone's.
 */
export type SidebarIconRowPlace = "wide" | "beside-bar" | "phone";

const includeEveryPlugin = () => true;
const includeSidebarPlugin = (pluginId: string) => !QUICK_ACCESS_PLUGIN_IDS.has(pluginId);
const HOSTS_PAGE_ID = "hosts";

function CountBadge({ count, testID }: { count: number; testID: string }) {
  return (
    <View pointerEvents="none" style={styles.badge} testID={testID}>
      <Text style={styles.badgeText}>{count}</Text>
    </View>
  );
}

function DestinationIcon({
  action,
  count,
  quiet,
  onBeforeNavigate,
}: {
  action: SidebarNavAction;
  count: number;
  /** A count that states how much is there, not one that needs attention. */
  quiet: boolean;
  onBeforeNavigate: () => void;
}) {
  const handlePress = useCallback(() => {
    onBeforeNavigate();
    action.onPress();
  }, [action, onBeforeNavigate]);
  const badgeTestID = `${action.testID}-${quiet ? "count" : "badge"}`;
  const badge = useMemo(
    () => (count > 0 ? <CountBadge count={count} testID={badgeTestID} /> : null),
    [badgeTestID, count],
  );
  return (
    <FooterIconButton
      testID={action.testID}
      label={action.label}
      accessibilityLabel={count > 0 ? `${action.label}. ${count}` : action.label}
      icon={action.icon}
      active={action.isActive}
      current={action.isActive}
      shortcutKeys={action.shortcutKeys}
      onPress={handlePress}
      badge={badge}
    />
  );
}

function DestinationMenuRow({
  action,
  count,
  onBeforeNavigate,
}: {
  action: SidebarNavAction;
  count: number;
  onBeforeNavigate: () => void;
}) {
  const handleSelect = useCallback(() => {
    onBeforeNavigate();
    action.onPress();
  }, [action, onBeforeNavigate]);
  const leading = useMemo(
    () => <DensityIcon icon={action.icon} size="sm" color="foregroundMuted" />,
    [action.icon],
  );
  const trailing = useMemo(
    () => (count > 0 ? <Text style={styles.menuCount}>{count}</Text> : null),
    [count],
  );
  return (
    <DropdownMenuItem
      testID={action.testID}
      leading={leading}
      trailing={trailing}
      onSelect={handleSelect}
    >
      {action.label}
    </DropdownMenuItem>
  );
}

function PhoneComputersIcon({
  onAddHost,
  onManageHosts,
  onOpenHostSettings,
}: SidebarIconHostActions) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<View | null>(null);
  const openPicker = useCallback(() => setOpen(true), []);
  const label = t("sidebar.actions.hosts");
  return (
    <SidebarHostPicker
      label={label}
      open={open}
      onOpenChange={setOpen}
      anchorRef={anchorRef}
      onAddHost={onAddHost}
      onManageHosts={onManageHosts}
      onOpenHostSettings={onOpenHostSettings}
    >
      <FooterIconButton
        buttonRef={anchorRef}
        icon={Server}
        label={label}
        onPress={openPicker}
        testID="sidebar-hosts-trigger"
      />
    </SidebarHostPicker>
  );
}

function UsageIcon({ label, openUsage }: { label: string; openUsage: () => void }) {
  return (
    <FooterIconButton
      icon={builtinSidebarNavIcon("usage")}
      label={label}
      onPress={openUsage}
      testID="sidebar-usage-icon"
    />
  );
}

/** A menu is drawn outside the sidebar's providers, so the command is handed to its row. */
function UsageMenuRow({ label, openUsage }: { label: string; openUsage: () => void }) {
  const leading = useMemo(
    () => <DensityIcon icon={builtinSidebarNavIcon("usage")} size="sm" color="foregroundMuted" />,
    [],
  );
  return (
    <DropdownMenuItem testID="sidebar-usage-icon" leading={leading} onSelect={openUsage}>
      {label}
    </DropdownMenuItem>
  );
}

const hostsLeading = <DensityIcon icon={Server} size="sm" color="foregroundMuted" />;
const monitorLeading = <DensityIcon icon={Monitor} size="sm" color="foregroundMuted" />;

function pluginEntry(
  key: string,
  group: ComponentProps<typeof PluginSidebarItem>["group"],
  buttonPresentation: "rail" | "icon",
  context: Omit<ComponentProps<typeof PluginSidebarItem>, "group" | "presentation">,
  needsRows = false,
): SidebarIconEntry {
  const onNeedsRows = () => useSidebarItemsNeedingRows.getState().add(key);
  return {
    key,
    label: group.title,
    row: needsRows ? (
      <PluginSidebarItem key={key} group={group} {...context} presentation="row" />
    ) : undefined,
    button: (
      <PluginSidebarItem
        key={key}
        group={group}
        {...context}
        presentation={buttonPresentation}
        onNeedsRows={onNeedsRows}
      />
    ),
    menu: <PluginSidebarItem key={key} group={group} {...context} presentation="menu" />,
  };
}

function CommandMenuRow({
  testID,
  icon,
  label,
  run,
}: {
  testID: string;
  icon: LucideIcon;
  label: string;
  run: () => void;
}) {
  const leading = useMemo(
    () => <DensityIcon icon={icon} size="sm" color="foregroundMuted" />,
    [icon],
  );
  return (
    <DropdownMenuItem testID={testID} leading={leading} onSelect={run}>
      {label}
    </DropdownMenuItem>
  );
}

/** One command as an icon on the row, and as a menu row when the row is full. */
function commandEntry(input: {
  key: string;
  testID: string;
  icon: LucideIcon;
  label: string;
  run: () => void;
}): SidebarIconEntry {
  const { key, testID, icon, label, run } = input;
  return {
    key,
    label,
    button: <FooterIconButton key={key} icon={icon} label={label} onPress={run} testID={testID} />,
    menu: <CommandMenuRow key={key} testID={testID} icon={icon} label={label} run={run} />,
  };
}

const HELP_PAGE_ID = "help";
const helpLeading = <DensityIcon icon={CircleHelp} size="sm" color="foregroundMuted" />;

function helpEntry(label: string): SidebarIconEntry {
  return {
    key: "help",
    label,
    button: <SidebarHelpMenu key="help" />,
    menu: (
      <DropdownMenuSubTrigger
        key="help"
        id={HELP_PAGE_ID}
        testID="sidebar-help"
        leading={helpLeading}
      >
        {label}
      </DropdownMenuSubTrigger>
    ),
    page: { id: HELP_PAGE_ID, title: label, content: <SidebarHelpMenuItems /> },
  };
}

/** The computer whose plugins the Plugins icon opens: the one on screen, else the picked one. */
function usePluginsServerId(): string | null {
  const active = useActiveWorkspaceSelection()?.serverId;
  const preferred = usePreferredComputer((state) => state.serverId);
  const hosts = useHosts();
  const known = [active, preferred].find((id) => hosts.some((host) => host.serverId === id));
  return known ?? hosts[0]?.serverId ?? null;
}

/** Projects heads the wide list, Search sits in the top row and New has its own button. */
function isRowDestination(id: string, phone: boolean): boolean {
  if (id === "search" || id === "new-workspace") return false;
  return id !== "library" || phone;
}

function computersEntry(
  t: TFunction,
  phone: boolean,
  { onAddHost, onManageHosts, onOpenHostSettings }: SidebarIconHostActions,
  onBeforeNavigate: () => void,
): SidebarIconEntry {
  const label = phone ? t("sidebar.actions.hosts") : t("quickAccess.computers");
  const hostActions = { onAddHost, onManageHosts, onOpenHostSettings };
  return {
    key: "computers",
    label,
    button: phone ? (
      <PhoneComputersIcon key="computers" {...hostActions} />
    ) : (
      <QuickAccessComputers key="computers" variant="icon" onBeforeNavigate={onBeforeNavigate} />
    ),
    menu: (
      <DropdownMenuSubTrigger
        key="computers"
        id={HOSTS_PAGE_ID}
        testID="sidebar-hosts-trigger"
        leading={phone ? hostsLeading : monitorLeading}
      >
        {label}
      </DropdownMenuSubTrigger>
    ),
    page: { id: HOSTS_PAGE_ID, title: label, content: <HostsPage {...hostActions} /> },
  };
}

/**
 * The bottom row's icons in their default order: Computers, the destinations in their Settings >
 * Sidebar order, plugin icons, then the sidebar's other controls. Search and New have their own places above.
 */
export function useSidebarIconEntries({
  place,
  anchorRef,
  onBeforeNavigate,
  hosts,
}: {
  place: SidebarIconRowPlace;
  /** Where a plugin popover lands. */
  anchorRef: RefObject<View | null>;
  onBeforeNavigate: () => void;
  hosts: SidebarIconHostActions;
}): SidebarIconEntry[] {
  const { t } = useTranslation();
  const besideBar = place === "beside-bar";
  const phone = place === "phone";
  const { actions, ordered, activity, sharedApps } = useQuickAccessDestinations(
    besideBar ? includeSidebarPlugin : includeEveryPlugin,
  );
  const { items: footerItems } = useSidebarNavItems("footer");
  const { inSidebar: usageHasRow } = useUsageInSidebar();
  const needingRows = useSidebarItemsNeedingRows((state) => state.keys);
  const openUsage = useOpenSidebarUsage();
  const pluginsServerId = usePluginsServerId();

  const entries: SidebarIconEntry[] = [];
  for (const item of ordered) {
    if (item.kind === "plugin") {
      const context = {
        section: "header" as const,
        fallbackAnchorRef: anchorRef,
        onBeforeNavigate,
      };
      const needsRows = needingRows.has(item.key);
      entries.push(pluginEntry(item.key, item.group, "rail", context, needsRows));
      continue;
    }
    if (besideBar || !isRowDestination(item.id, phone)) continue;
    const action = actions[item.id];
    let count = 0;
    if (item.id === "activity") count = activity.total;
    if (item.id === "shared-apps") count = sharedApps.count;
    entries.push({
      key: item.key,
      label: action.label,
      button: (
        <DestinationIcon
          key={item.key}
          action={action}
          count={count}
          quiet={item.id === "shared-apps"}
          onBeforeNavigate={onBeforeNavigate}
        />
      ),
      menu: (
        <DestinationMenuRow
          key={item.key}
          action={action}
          count={count}
          onBeforeNavigate={onBeforeNavigate}
        />
      ),
    });
  }

  for (const item of footerItems) {
    if (item.kind !== "plugin" || !item.visible) continue;
    if (item.group.kind !== "footer" || item.group.presentation !== "icon") continue;
    const context = { section: "footer" as const, fallbackAnchorRef: anchorRef, onBeforeNavigate };
    entries.push(pluginEntry(footerIconKey(item.key), item.group, "icon", context));
  }

  if (besideBar) return entries;

  if (phone) {
    entries.push(
      commandEntry({
        key: "archived",
        testID: "sidebar-archived",
        icon: Archive,
        label: t("sidebar.archived.title"),
        run: () => {
          onBeforeNavigate();
          useKeyboardShortcutsStore.getState().setCommandCenterOpen(true, { tab: "archived" });
        },
      }),
    );
  }

  // Plugins sits second so it stays on the row at phone widths.
  if (pluginsServerId) {
    entries.unshift(
      commandEntry({
        key: "plugins",
        testID: "sidebar-plugins",
        icon: Blocks,
        label: t("settings.hostSections.plugins"),
        run: () => {
          onBeforeNavigate();
          router.push(buildSettingsHostSectionRoute(pluginsServerId, "plugins"));
        },
      }),
    );
  }
  entries.unshift(computersEntry(t, phone, hosts, onBeforeNavigate));

  if (!usageHasRow) {
    const label = t("sidebar.footer.usage");
    entries.push({
      key: "usage",
      label,
      button: <UsageIcon key="usage" label={label} openUsage={openUsage} />,
      menu: <UsageMenuRow key="usage" label={label} openUsage={openUsage} />,
    });
  }

  if (phone) {
    const { onImportSession } = hosts;
    if (onImportSession) {
      entries.push(
        commandEntry({
          key: "import-session",
          testID: "sidebar-import-session",
          icon: Import,
          label: t("importSession.title"),
          run: onImportSession,
        }),
      );
    }
    entries.push(
      commandEntry({
        key: "account",
        testID: "sidebar-account",
        icon: UserRound,
        label: t("settings.sections.account"),
        run: () => {
          onBeforeNavigate();
          router.push(buildSettingsSectionRoute("account"));
        },
      }),
      helpEntry(t("sidebar.help.trigger")),
    );
  }
  return entries;
}

const styles = StyleSheet.create((theme) => ({
  badge: {
    position: "absolute",
    top: 0,
    right: 0,
    minWidth: 14,
    height: 14,
    paddingHorizontal: 3,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    color: theme.colors.accentForeground,
    fontSize: 10,
    fontWeight: theme.fontWeight.semibold,
  },
  menuCount: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
