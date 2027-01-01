import { useCallback, useMemo, type ReactElement, type ReactNode } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { MenuItem, MenuRoot, MenuSurface, MenuTrigger } from "@/components/ui/menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useBotsStrings } from "../kit/strings";
import type { ProjectHeadingActions } from "../project-headings/heading-row";

/** One menu for the right click and the "More" button, as on a Bot's row. */
function ProjectMenuSurface({
  projectId,
  name,
  actions,
}: {
  projectId: string;
  name: string;
  actions: ProjectHeadingActions;
}) {
  const { t } = useBotsStrings();
  const chat = useCallback(() => actions.openTeamChat(projectId), [actions, projectId]);
  const edit = useCallback(() => actions.editProject(projectId), [actions, projectId]);
  return (
    <MenuSurface sheetTitle={name} width={240} testID={`bot-project-menu-${projectId}`}>
      <MenuItem onSelect={chat} testID={`bot-project-chat-${projectId}`}>
        {t("botsHeadings.teamChat")}
      </MenuItem>
      <MenuItem onSelect={edit} testID={`bot-project-settings-${projectId}`}>
        {t("botsHeadings.settings")}
      </MenuItem>
    </MenuSurface>
  );
}

/**
 * A project's row in the Messages list. It has no Move items: this list keeps its own order, which a
 * drag changes. The project's settings are where it is renamed or removed.
 */
export function ProjectRosterRow({
  project,
  actions,
  children,
}: {
  project: { id: string; name: string };
  actions: ProjectHeadingActions;
  children: ReactNode;
}): ReactElement {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const name = project.name.trim() || t("Untitled project");
  const surface = useMemo(
    () => <ProjectMenuSurface projectId={project.id} name={name} actions={actions} />,
    [actions, name, project.id],
  );
  return (
    <View style={styles.frame}>
      <ContextMenu>
        <ContextMenuTrigger contextOnly enabledOnMobile={false} style={styles.rowSlot}>
          {children}
        </ContextMenuTrigger>
        {surface}
      </ContextMenu>
      <MenuRoot compactMode="sheet">
        <MenuTrigger
          accessibilityRole="button"
          accessibilityLabel={t("More actions for {{name}}", { name })}
          style={compact ? styles.moreTouch : styles.more}
          testID={`bot-project-more-${project.id}`}
        >
          <MoreHorizontal size={16} color={styles.moreIcon.color} />
        </MenuTrigger>
        {surface}
      </MenuRoot>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  frame: { flexDirection: "row", alignItems: "center", gap: theme.spacing[0.5] },
  rowSlot: { flex: 1, minWidth: 0 },
  more: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  moreTouch: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
  moreIcon: { color: theme.colors.foregroundMuted },
}));
