import { router, usePathname } from "expo-router";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Plus from "lucide-react-native/icons/plus";
import { useCallback, useMemo, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useLibraryView } from "@/components/sidebar/library-view";
import { SidebarHeaderRow } from "@/components/sidebar/sidebar-header-row";
import { PressHighlight } from "@/components/ui/press-highlight";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useShortcutKeys } from "@/keyboard";
import type { Theme } from "@/styles/theme";
import { buildOpenProjectRoute } from "@/utils/host-routes";
import { useNewChatRoute } from "./use-new-chat-route";

const ThemedChevron = withUnistyles(ChevronRight);
const chevronMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** New Chat with Search and the collapse control beside it. */
export function NewChatRow({
  searchControl,
  collapseControl,
  onBeforeNavigate,
}: {
  searchControl: ReactElement | null;
  collapseControl: ReactElement | null;
  onBeforeNavigate: () => void;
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
    <View style={styles.newChatRow}>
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
      {searchControl}
      {collapseControl}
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
  newChat: { flex: 1, minWidth: 0 },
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
