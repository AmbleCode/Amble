import ChevronUp from "lucide-react-native/icons/chevron-up";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import Settings from "lucide-react-native/icons/settings";
import { usePathname } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { QuickAccessAccountMenu } from "@/components/quick-access/account-menu";
import { useAccountIdentity } from "@/components/quick-access/use-account-identity";
import {
  FooterIconButton,
  IconLongPressContext,
} from "@/components/sidebar/sidebar-footer-icon-button";
import { SidebarFooterMenuTrigger } from "@/components/sidebar/sidebar-footer-menu-trigger";
import { SidebarHelpMenu, SidebarHelpMenuItems } from "@/components/sidebar/sidebar-help-menu";
import { DensityIcon } from "@/components/ui/density-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSubTrigger,
  type MenuPageDefinition,
} from "@/components/ui/dropdown-menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useShortcutKeys } from "@/keyboard";
import { openSettingsFromSidebar } from "@/navigation/settings-navigation";
import { useLeadingRegionLayout } from "@/shell-layout/provider";
import { splitSidebarIconRow } from "@/sidebar-nav/icon-order";
import { useActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";
import type { SidebarIconEntry } from "./entry";
import { ReorderIconsSheet } from "./reorder-sheet";
import { SortableIcons } from "./sortable";
import { useSidebarIconEntries, type SidebarIconHostActions } from "./use-icon-entries";
import { useOrderedEntries } from "./use-ordered-entries";

const HELP_PAGE_ID = "help";
const reorderLeading = <DensityIcon icon={ChevronUp} size="sm" color="foregroundMuted" />;
const helpLeading = <DensityIcon icon={CircleHelp} size="sm" color="foregroundMuted" />;

/**
 * The wide sidebar's bottom row. Its icons fill the width in the person's order; the rest go behind
 * the caret. The account ends the line, or Help and Settings while signed out. Beside the Quick Access Bar, which has the account
 * and its own destinations, it holds the plugin icons only.
 */
export function SidebarIconRow({
  besideBar,
  onBeforeNavigate,
  hosts,
}: {
  besideBar: boolean;
  onBeforeNavigate: () => void;
  hosts: SidebarIconHostActions;
}) {
  const { t } = useTranslation();
  const anchorRef = useRef<View | null>(null);
  const entries = useSidebarIconEntries({
    place: besideBar ? "beside-bar" : "wide",
    anchorRef,
    onBeforeNavigate,
    hosts,
  });
  const { ordered, move, inMore, showOnBar, reordering, startReordering, stopReordering } =
    useOrderedEntries(entries);
  const { signedIn } = useAccountIdentity();
  const pathname = usePathname();
  const activeWorkspace = useActiveWorkspaceSelection();
  const settingsKeys = useShortcutKeys("paseo/settings.toggle");
  const { footerControlSize } = useLeadingRegionLayout();
  const [width, setWidth] = useState(0);
  const measure = useCallback(
    (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    [],
  );
  const openSettings = useCallback(() => {
    openSettingsFromSidebar({ workspace: activeWorkspace, isCompact: false });
  }, [activeWorkspace]);

  if (besideBar && entries.length === 0) return null;
  // Items that cannot be one icon keep their rows, above the line of icons.
  const rows = ordered.flatMap((entry) => entry.row ?? []);
  const icons = ordered.filter((entry) => !entry.row);
  const pinned = icons.filter((entry) => !inMore.has(entry.key));

  const split = splitSidebarIconRow({
    width,
    slot: footerControlSize,
    icons: pinned.length,
    fixed: besideBar ? 0 : 1,
    help: !besideBar && !signedIn,
    alwaysOverflow: pinned.length < icons.length,
  });
  const inline = pinned.slice(0, split.inline);
  const byKey = new Map(inline.map((entry) => [entry.key, entry]));
  const settingsLabel = t("sidebar.actions.settings");

  return (
    <View style={styles.frame}>
      {rows.length > 0 ? (
        <ScrollView style={styles.itemRows} testID="sidebar-item-rows">
          {rows}
        </ScrollView>
      ) : null}
      <View
        ref={anchorRef}
        collapsable={false}
        onLayout={measure}
        style={styles.row}
        testID="sidebar-icon-row"
        role="navigation"
        accessibilityLabel={t("sidebar.actions.navigation")}
      >
        <IconLongPressContext.Provider value={startReordering}>
          <View style={styles.icons} testID="sidebar-footer-icons">
            <SortableIcons
              keys={inline.map((entry) => entry.key)}
              onMove={move}
              renderIcon={(key) => <View key={key}>{byKey.get(key)?.button}</View>}
            />
          </View>
        </IconLongPressContext.Provider>
        {split.helpInline ? <SidebarHelpMenu /> : null}
        {split.overflow && width > 0 ? (
          <OverflowMenu
            entries={icons.filter((entry) => !byKey.has(entry.key))}
            help={!besideBar && !signedIn && !split.helpInline}
            onReorder={startReordering}
          />
        ) : null}
        {!besideBar && signedIn ? (
          <QuickAccessAccountMenu asIcon onBeforeNavigate={onBeforeNavigate} />
        ) : null}
        {besideBar || signedIn ? null : (
          <FooterIconButton
            testID="sidebar-settings"
            label={settingsLabel}
            icon={Settings}
            shortcutKeys={settingsKeys}
            active={pathname.startsWith("/settings")}
            current={pathname.startsWith("/settings")}
            onPress={openSettings}
          />
        )}
      </View>
      <ReorderIconsSheet
        visible={reordering}
        items={icons}
        inMore={inMore}
        onMove={move}
        onShowOnBar={showOnBar}
        onClose={stopReordering}
      />
    </View>
  );
}

function OverflowMenu({
  entries,
  help,
  onReorder,
}: {
  entries: readonly SidebarIconEntry[];
  help: boolean;
  onReorder: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  // A phone-sized window has no room beside the menu, so a flyout would cover its own rows.
  const isCompact = useIsCompactFormFactor();
  const helpLabel = t("sidebar.help.trigger");
  const pages = useMemo((): MenuPageDefinition[] => {
    const result = entries.flatMap((entry) => entry.page ?? []);
    if (help)
      result.push({ id: HELP_PAGE_ID, title: helpLabel, content: <SidebarHelpMenuItems /> });
    return result;
  }, [entries, help, helpLabel]);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen} inlinePages={isCompact}>
      <SidebarFooterMenuTrigger
        icon={ChevronUp}
        label={t("sidebar.actions.moreActions")}
        menuOpen={open}
        testID="sidebar-footer-overflow"
      />
      <DropdownMenuContent
        side="top"
        align="end"
        offset={8}
        width={240}
        pages={pages}
        scrollable
        testID="sidebar-footer-overflow-menu"
      >
        {entries.map((entry) => entry.menu)}
        {help ? (
          <DropdownMenuSubTrigger id={HELP_PAGE_ID} testID="sidebar-help" leading={helpLeading}>
            {helpLabel}
          </DropdownMenuSubTrigger>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem testID="sidebar-reorder" leading={reorderLeading} onSelect={onReorder}>
          {t("quickAccess.customizeBar")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { paddingHorizontal: theme.spacing[2], paddingBottom: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center" },
  // Rows scroll before they crowd out the workspaces.
  itemRows: { flexGrow: 0, maxHeight: 200 },
  icons: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", overflow: "hidden" },
}));
