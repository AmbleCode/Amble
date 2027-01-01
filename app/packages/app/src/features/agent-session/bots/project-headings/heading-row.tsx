import { createContext, useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { useBotsStrings } from "../kit/strings";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { controlIconSize } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { PressHighlight } from "@/components/ui/press-highlight";
import type { Theme } from "@/styles/theme";
import type { ProjectHeading } from "./model";

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const OpenChevron = withUnistyles(ChevronDown, mutedMapping);
const FoldedChevron = withUnistyles(ChevronRight, mutedMapping);
const menuIcon = <MoreHorizontal size={controlIconSize.sm} />;

/** What a project heading can do. Each one opens or changes something the project already owns. */
export interface ProjectHeadingActions {
  openTeamChat(projectId: string): void;
  move(projectId: string, step: -1 | 1, shown: readonly string[]): void;
  /** The project's own settings, where it is renamed or removed. */
  editProject(projectId: string): void;
}

/** The same actions for a project's row in a list that has no headings. */
export const ProjectRowActions = createContext<ProjectHeadingActions | null>(null);

export function ProjectHeadingRow({
  heading,
  folded,
  toggle,
  shown,
  actions,
}: {
  heading: ProjectHeading;
  folded: boolean;
  toggle(key: string): void;
  /** The project ids that have a heading, in order. */
  shown: readonly string[];
  actions?: ProjectHeadingActions;
}) {
  const { t } = useBotsStrings();
  const { key, project, items } = heading;
  const name = project ? project.name.trim() || t("Untitled project") : t("botsHeadings.other");
  const press = useCallback(() => toggle(key), [toggle, key]);
  const state = useMemo(() => ({ expanded: !folded }), [folded]);
  return (
    <View style={styles.row} testID={`bots-heading-${project ? project.id : "other"}`}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t(folded ? "botsHeadings.expand" : "botsHeadings.collapse", {
          name,
          total: items.length,
        })}
        accessibilityState={state}
        aria-expanded={!folded}
        onPress={press}
        style={styles.fold}
        testID={`bots-heading-fold-${project ? project.id : "other"}`}
      >
        {folded ? (
          <FoldedChevron size={controlIconSize.sm} />
        ) : (
          <OpenChevron size={controlIconSize.sm} />
        )}
        <Text accessibilityRole="header" style={styles.title} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.count}>{items.length}</Text>
      </PressHighlight>
      {project && actions ? (
        <HeadingMenu projectId={project.id} name={name} shown={shown} actions={actions} />
      ) : null}
    </View>
  );
}

function HeadingMenu({
  projectId,
  name,
  shown,
  actions,
}: {
  projectId: string;
  name: string;
  shown: readonly string[];
  actions: ProjectHeadingActions;
}) {
  const { t } = useBotsStrings();
  const index = shown.indexOf(projectId);
  const open = useCallback(() => actions.openTeamChat(projectId), [actions, projectId]);
  const up = useCallback(() => actions.move(projectId, -1, shown), [actions, projectId, shown]);
  const down = useCallback(() => actions.move(projectId, 1, shown), [actions, projectId, shown]);
  const edit = useCallback(() => actions.editProject(projectId), [actions, projectId]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={t("More actions for {{name}}", { name })}
        style={styles.menu}
        testID={`bots-heading-menu-${projectId}`}
      >
        {menuIcon}
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end" width={240}>
        <DropdownMenuItem onSelect={open}>{t("botsHeadings.teamChat")}</DropdownMenuItem>
        <DropdownMenuItem onSelect={up} disabled={index <= 0}>
          {t("botsHeadings.moveUp")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={down} disabled={index < 0 || index >= shown.length - 1}>
          {t("botsHeadings.moveDown")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={edit}>{t("botsHeadings.settings")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2], alignSelf: "stretch" },
  fold: {
    flexShrink: 1,
    flexGrow: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  title: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  count: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  menu: {
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
  },
}));
