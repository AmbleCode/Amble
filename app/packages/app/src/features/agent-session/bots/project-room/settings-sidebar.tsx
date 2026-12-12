import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ChevronRight, Settings2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData, BotsProject } from "../model";
import { BotsProjectSettings, type ProjectBoardProps } from "../project-board";
import { projectPages } from "./coordinator";
import { SettingsSidebarShell } from "../settings-sidebar-shell";
import { ProjectPagesList } from "./pages-sidebar";
import { RoomItems } from "./room-items";

const MutedChevron = withUnistyles(ChevronRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

const EXPANDED = { expanded: true };
const COLLAPSED = { expanded: false };

/** Shows or hides the project sidebar. It sits in the header so the pane can close fully. */
export function ProjectSettingsToggle({ open, toggle }: { open: boolean; toggle(): void }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const label = open ? t("Close project settings") : t("Open project settings");
  return (
    <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={Settings2}
          accessibilityLabel={label}
          accessibilityState={open ? EXPANDED : COLLAPSED}
          onPress={toggle}
          numberOfLines={1}
          style={styles.toggle}
          textStyle={styles.toggle}
          testID="bot-project-settings-toggle"
        >
          {compact ? undefined : t("Project settings")}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <Text style={styles.tooltipText}>{label}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function SidebarRow({
  label,
  value,
  onPress,
  testID,
}: {
  label: string;
  value: string;
  onPress(): void;
  testID: string;
}) {
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      onPress={onPress}
      style={styles.row}
      testID={testID}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowTrailing}>
        <Text style={styles.rowValue} numberOfLines={1}>
          {value}
        </Text>
        <MutedChevron />
      </View>
    </PressHighlight>
  );
}

/**
 * The room's right-hand sidebar. Its first view holds the project's settings (name, Space, org
 * chart and removal, from the existing project settings owner) and a Pages row; Pages opens a
 * second view with a Back button. Both views edit the same saved project data as the Projects list.
 */
export function ProjectSidebar({
  data,
  project,
  board,
  openPage,
  newPage,
  chats,
  close,
}: {
  data: DotsData;
  project: BotsProject;
  /** The Coordinator's chats, shown as a regular bot's Chats group is. */
  chats?: ReactNode;
  board: Omit<ProjectBoardProps, "data" | "settingsRequest" | "settingsRequestHandled">;
  openPage(pageId: string): void;
  newPage(): void;
  /** Kept for callers; the org chart replaced the member list. */
  openBot?(dotId: string): void;
  close(): void;
}) {
  const { t } = useTranslation();
  const [view, setView] = useState<"settings" | "pages">("settings");
  const showPages = useCallback(() => setView("pages"), []);
  const showSettings = useCallback(() => setView("settings"), []);
  const count = projectPages(data, project).length;
  const afterOrgChart = useMemo(
    () => (
      <SidebarRow
        label={t("Pages")}
        value={count === 1 ? t("1 page") : t("{{count}} pages", { count })}
        onPress={showPages}
        testID="bot-project-pages-row"
      />
    ),
    [count, showPages, t],
  );
  if (view === "pages")
    return (
      <ProjectPagesList
        data={data}
        project={project}
        openPage={openPage}
        newPage={newPage}
        back={showSettings}
      />
    );
  return (
    <SettingsSidebarShell
      title={t("Project settings")}
      closeLabel={t("Close project settings")}
      testID="bot-project-sidebar"
      closeTestID="bot-project-sidebar-close"
      close={close}
    >
      <BotsProjectSettings
        {...board}
        data={data}
        project={project}
        close={close}
        afterOrgChart={afterOrgChart}
      />
      <RoomItems data={data} project={project} />
      {chats ? (
        <View testID="bot-project-chats">
          <Text style={styles.chatsTitle} accessibilityRole="header">
            {t("Chats")}
          </Text>
          {chats}
        </View>
      ) : null}
    </SettingsSidebarShell>
  );
}

const styles = StyleSheet.create((theme) => ({
  chatsTitle: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
    paddingBottom: theme.spacing[2],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingHorizontal: theme.spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  rowLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  rowTrailing: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  rowValue: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  toggle: { flexShrink: 1, minWidth: 0 },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
