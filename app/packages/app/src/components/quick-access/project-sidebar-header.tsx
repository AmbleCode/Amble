import { router, usePathname } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { useCallback, useMemo, useRef, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useLibraryView } from "@/components/sidebar/library-view";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useShortcutKeys } from "@/keyboard";
import { PluginSidebarItem } from "@/plugins/sidebar-items";
import type { PluginSidebarNavItem } from "@/sidebar-nav/model";
import { useSidebarNavItems } from "@/sidebar-nav";
import type { Theme } from "@/styles/theme";
import { buildOpenProjectRoute } from "@/utils/host-routes";
import { QUICK_ACCESS_PLUGIN_IDS } from "./layout";
import { useNewChatRoute } from "./use-new-chat-route";

const ThemedChevron = withUnistyles(ChevronRight);
const chevronMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** New Chat with the collapse control beside it. */
export function NewChatRow({
  collapseControl,
  onBeforeNavigate,
  rowsFollow,
}: {
  collapseControl: ReactElement | null;
  onBeforeNavigate: () => void;
  /** More sidebar rows come straight after, so New Chat keeps their spacing. */
  rowsFollow: boolean;
}) {
  const { t } = useTranslation();
  const route = useNewChatRoute();
  const keys = useShortcutKeys("paseo/workspace.new");
  const pathname = usePathname();
  const openNewChat = useCallback(() => {
    onBeforeNavigate();
    // Already on a new chat: swap it in place, so a second press never stacks another copy.
    if (pathname === "/new") router.replace(route);
    else router.push(route);
  }, [onBeforeNavigate, pathname, route]);
  return (
    <View style={[styles.newChatRow, rowsFollow && styles.newChatAmongRows]}>
      <View style={styles.newChat}>
        <SidebarHeaderRow
          icon={Plus}
          label={t("quickAccess.newChat")}
          tooltip={t("sidebar.tooltips.new-workspace")}
          shortcutKeys={keys}
          onPress={openNewChat}
          testID="sidebar-global-new-workspace"
          variant="compact"
        />
      </View>
      {collapseControl}
    </View>
  );
}

/** The visible plugin header items the sidebar draws; the bar's own icons are left to the bar. */
function usePluginHeaderItems(): PluginSidebarNavItem<"header">[] {
  const { items } = useSidebarNavItems("header");
  return items.filter(
    (item): item is PluginSidebarNavItem<"header"> =>
      item.kind === "plugin" && item.visible && !QUICK_ACCESS_PLUGIN_IDS.has(item.group.pluginId),
  );
}

/** Whether any plugin has a header row to place under New Chat. */
export function useHasPluginHeaderRows(): boolean {
  return usePluginHeaderItems().length > 0;
}

/** Plugin header rows, in the saved order. */
export function PluginHeaderRows({ onBeforeNavigate }: { onBeforeNavigate: () => void }) {
  const items = usePluginHeaderItems();
  const rowsRef = useRef<View | null>(null);
  return (
    <View ref={rowsRef} collapsable={false} style={styles.pluginRows}>
      {items.map((item) => (
        <PluginSidebarItem
          key={item.key}
          group={item.group}
          section="header"
          fallbackAnchorRef={rowsRef}
          onBeforeNavigate={onBeforeNavigate}
        />
      ))}
    </View>
  );
}

/** "Projects ›": the heading of the project list, and the way to the Projects page. */
export function ProjectsLink({ onBeforeNavigate }: { onBeforeNavigate?: () => void }) {
  const { t } = useTranslation();
  const selected = usePathname() === "/open-project";
  const open = useCallback(() => {
    onBeforeNavigate?.();
    // The heading has always led back from a filtered list to every project.
    useLibraryView.getState().setView("library");
    router.push(buildOpenProjectRoute());
  }, [onBeforeNavigate]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Tooltip delayDuration={300}>
      <TooltipTrigger asChild>
        <PressHighlight
          testID="sidebar-library"
          accessibilityRole="button"
          accessibilityState={accessibilityState}
          accessibilityHint={t("sidebar.tooltips.library")}
          aria-current={selected ? "page" : undefined}
          onPress={open}
          style={styles.projectsLink}
        >
          <Text style={styles.projectsText}>{t("quickAccess.projects")}</Text>
          <ThemedChevron size={14} uniProps={chevronMapping} />
        </PressHighlight>
      </TooltipTrigger>
      <TooltipContent side="right" offset={8} testID="sidebar-library-tooltip">
        <Text style={styles.tooltipText}>{t("sidebar.tooltips.library")}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

const styles = StyleSheet.create((theme) => ({
  newChatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: theme.spacing[2],
  },
  // The same 2 between rows as the list below.
  newChatAmongRows: { paddingBottom: 2 },
  newChat: { flex: 1, minWidth: 0 },
  pluginRows: { gap: 2, paddingBottom: theme.spacing[1.5] },
  projectsLink: {
    minHeight: 32,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  projectsText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.base },
}));
