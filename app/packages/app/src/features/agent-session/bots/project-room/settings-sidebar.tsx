import { useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Settings2 from "lucide-react-native/icons/settings-2";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData, BotsProject } from "../model";
import { BotsProjectSettings, type ProjectBoardProps } from "../project-board";
import { SettingsSidebarShell } from "../settings-sidebar-shell";
import { CoordinatorSettingsSection } from "./coordinator-settings-section";
import { RoomItems } from "./room-items";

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

/**
 * The room's right-hand sidebar: the project's settings (org chart, Space, name and removal, from
 * the existing project settings owner). Its Space row opens the Space, where the pages are. It
 * edits the same saved project data as the Projects list.
 */
export function ProjectSidebar({
  data,
  project,
  board,
  chats,
  close,
}: {
  data: DotsData;
  project: BotsProject;
  /** The Coordinator's chats, shown as a regular bot's Chats group is. */
  chats?: ReactNode;
  board: Omit<ProjectBoardProps, "data" | "settingsRequest" | "settingsRequestHandled">;
  /** Kept for callers; the org chart replaced the member list. */
  openBot?(dotId: string): void;
  close(): void;
}) {
  const { t } = useTranslation();
  const coordinator = useMemo(
    () => (
      <CoordinatorSettingsSection project={project} actions={board.actions} active={board.active} />
    ),
    [project, board.actions, board.active],
  );
  const extras = useMemo(
    () => (
      <>
        <RoomItems data={data} project={project} />
        {chats ? (
          <View testID="bot-project-chats">
            <Text style={styles.chatsTitle} accessibilityRole="header">
              {t("Chats")}
            </Text>
            {chats}
          </View>
        ) : null}
      </>
    ),
    [data, project, chats, t],
  );
  return (
    <SettingsSidebarShell title={t("Project settings")} testID="bot-project-sidebar">
      <BotsProjectSettings
        {...board}
        data={data}
        project={project}
        close={close}
        spaceRow
        afterIdentity={coordinator}
        beforeRemove={extras}
      />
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
  toggle: { flexShrink: 1, minWidth: 0 },
  tooltipText: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
