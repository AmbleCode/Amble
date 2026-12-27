import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import { useBotsStrings } from "../kit/strings";
import {
  MenuHint,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuSubTrigger,
  MenuSurface,
  MenuTextField,
  MenuTrigger,
  type MenuPageDefinition,
} from "@/components/ui/menu";
import { ContextMenuTrigger, ContextMenu } from "@/components/ui/context-menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Dot } from "../model";
import { RENAME_MAX_LENGTH, type BotRosterActions } from "./types";

/** One project the bot can be added to or removed from. */
function ProjectItem({
  dotId,
  project,
  assignProject,
}: {
  dotId: string;
  project: { id: string; name: string; dotIds: readonly string[] };
  assignProject(dotId: string, projectId: string, assigned: boolean): void;
}) {
  const { t } = useBotsStrings();
  const member = project.dotIds.includes(dotId);
  const select = useCallback(
    () => assignProject(dotId, project.id, !member),
    [assignProject, dotId, project.id, member],
  );
  return (
    <MenuItem onSelect={select} testID={`bot-roster-project-${dotId}-${project.id}`}>
      {member
        ? t("Remove from {{project}}", { project: project.name })
        : t("Add to {{project}}", { project: project.name })}
    </MenuItem>
  );
}

function botLabel(dot: Dot, fallback: string): string {
  return dot.name.trim() || fallback;
}

/**
 * The one list of bot actions, rendered by both the right-click menu and the visible "More"
 * button so the two cannot drift (docs/menus.md). Every item calls an existing owner through
 * `BotRosterActions`; nothing here changes data itself.
 */
function RosterMenuSurface({
  dot,
  actions,
  extra,
  header,
}: {
  dot: Dot;
  actions: BotRosterActions;
  /** Items only one place offers, above Remove. */
  extra?: ReactNode;
  /** What one place shows about the Bot above the actions. */
  header?: ReactNode;
}) {
  const { t } = useBotsStrings();
  const [draftName, setDraftName] = useState(dot.name);
  const [renameError, setRenameError] = useState("");
  const name = botLabel(dot, t("Unnamed bot"));
  const open = useCallback(() => actions.open(dot.id), [actions, dot.id]);
  const newTask = useCallback(() => actions.newTask(dot.id), [actions, dot.id]);
  const changePet = useCallback(() => actions.changePet(dot.id), [actions, dot.id]);
  const exportBot = useCallback(() => actions.exportBot(dot.id), [actions, dot.id]);
  const remove = useCallback(() => actions.remove(dot.id), [actions, dot.id]);
  const togglePin = useCallback(() => actions.togglePin?.(dot.id), [actions, dot.id]);
  const hide = useCallback(() => actions.hide?.(dot.id), [actions, dot.id]);
  const scheduleState = actions.setSchedulePaused ? (actions.schedule?.(dot.id) ?? null) : null;
  const toggleSchedule = useCallback(
    () => actions.setSchedulePaused?.(dot.id, scheduleState !== "paused"),
    [actions, dot.id, scheduleState],
  );
  const { assignProject, projects } = actions;
  const saveName = useCallback(() => {
    const next = draftName.trim();
    if (!next) {
      setRenameError(t("Enter a name for this bot. DOTS_BOT_NAME_REQUIRED"));
      return;
    }
    setRenameError("");
    actions.rename(dot.id, next);
  }, [actions, dot.id, draftName, t]);
  const pages = useMemo<MenuPageDefinition[]>(
    () => [
      {
        id: "rename",
        title: t("Rename bot"),
        hoverIntent: false,
        content: (
          <>
            <MenuTextField
              initialValue={draftName}
              onChangeText={setDraftName}
              placeholder={t("Bot name")}
              accessibilityLabel={t("Name for {{name}}", { name })}
              autoFocus
              testID={`bot-roster-rename-field-${dot.id}`}
            />
            {renameError ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {renameError}
              </Text>
            ) : (
              <MenuHint>{t("Up to {{count}} characters", { count: RENAME_MAX_LENGTH })}</MenuHint>
            )}
            <MenuItem
              onSelect={saveName}
              closeOnSelect={Boolean(draftName.trim())}
              testID={`bot-roster-rename-save-${dot.id}`}
            >
              {t("Save name")}
            </MenuItem>
          </>
        ),
      },
    ],
    [t, draftName, name, dot.id, renameError, saveName],
  );
  const allPages = useMemo<MenuPageDefinition[]>(
    () =>
      assignProject && projects?.length
        ? [
            ...pages,
            {
              id: "projects",
              title: t("Projects"),
              content: (
                <>
                  {projects.map((project) => (
                    <ProjectItem
                      key={project.id}
                      dotId={dot.id}
                      project={project}
                      assignProject={assignProject}
                    />
                  ))}
                </>
              ),
            },
          ]
        : pages,
    [assignProject, dot.id, pages, projects, t],
  );
  return (
    <MenuSurface
      pages={allPages}
      sheetTitle={name}
      width={240}
      testID={`bot-roster-menu-${dot.id}`}
    >
      {header}
      <MenuItem onSelect={open} testID={`bot-roster-open-${dot.id}`}>
        {t("Open")}
      </MenuItem>
      <MenuItem onSelect={newTask} testID={`bot-roster-new-task-${dot.id}`}>
        {t("New task with this bot")}
      </MenuItem>
      <MenuSubTrigger id="rename" testID={`bot-roster-rename-${dot.id}`}>
        {t("Rename")}
      </MenuSubTrigger>
      <MenuItem onSelect={changePet} testID={`bot-roster-pet-${dot.id}`}>
        {t("Change pet")}
      </MenuItem>
      <MenuItem onSelect={exportBot} testID={`bot-roster-export-${dot.id}`}>
        {t("Export bot package")}
      </MenuItem>
      {actions.togglePin ? (
        <MenuItem onSelect={togglePin} testID={`bot-roster-pin-${dot.id}`}>
          {actions.isPinned?.(dot.id) ? t("Unpin") : t("Pin to top")}
        </MenuItem>
      ) : null}
      {actions.hide ? (
        <MenuItem onSelect={hide} testID={`bot-roster-hide-${dot.id}`}>
          {t("Hide from list")}
        </MenuItem>
      ) : null}
      {scheduleState ? (
        <MenuItem onSelect={toggleSchedule} testID={`bot-roster-schedule-${dot.id}`}>
          {scheduleState === "paused"
            ? t("Resume {{name}}'s schedule", { name })
            : t("Pause {{name}}'s schedule", { name })}
        </MenuItem>
      ) : null}
      {assignProject && projects?.length ? (
        <MenuSubTrigger id="projects" testID={`bot-roster-projects-${dot.id}`}>
          {t("Projects for {{name}}", { name })}
        </MenuSubTrigger>
      ) : null}
      {extra}
      <MenuSeparator />
      <MenuItem destructive onSelect={remove} testID={`bot-roster-remove-${dot.id}`}>
        {t("Remove bot")}
      </MenuItem>
    </MenuSurface>
  );
}

/** The More button of a Bot drawn outside the list: the same menu its row has. */
export function BotRosterMore({
  dot,
  actions,
  triggerStyle,
  icon,
  editSettings,
  header,
  moreItems,
  open,
  onOpenChange,
  triggerProps,
  testID,
}: {
  dot: Dot;
  actions: BotRosterActions;
  triggerStyle: StyleProp<ViewStyle>;
  icon: ReactNode;
  editSettings?(): void;
  header?: ReactNode;
  /** Items only this place offers, after the Bot's settings. */
  moreItems?: ReactNode;
  /** For a place that also opens the menu by holding or right-clicking the Bot. */
  open?: boolean;
  onOpenChange?(open: boolean): void;
  triggerProps?: { onFocus(): void; onBlur(): void };
  /** Where the list's own row stands beside this place, its button needs another name. */
  testID?: string;
}): ReactElement {
  const { t } = useBotsStrings();
  const name = botLabel(dot, t("Unnamed bot"));
  const extra = useMemo(
    () => (
      <>
        {editSettings ? (
          <MenuItem onSelect={editSettings} testID={`bot-roster-settings-${dot.id}`}>
            {t("Edit {{name}} settings", { name })}
          </MenuItem>
        ) : null}
        {moreItems}
      </>
    ),
    [dot.id, editSettings, moreItems, name, t],
  );
  return (
    <MenuRoot compactMode="sheet" open={open} onOpenChange={onOpenChange}>
      <MenuTrigger
        {...triggerProps}
        accessibilityRole="button"
        accessibilityLabel={t("More actions for {{name}}", { name })}
        style={triggerStyle}
        testID={testID ?? `bot-roster-more-${dot.id}`}
      >
        {icon}
      </MenuTrigger>
      <RosterMenuSurface dot={dot} actions={actions} extra={extra} header={header} />
    </MenuRoot>
  );
}

/**
 * Wraps a roster row. Right click opens the menu on the web and desktop; the always-visible More
 * button opens the same menu for keyboard, touch and anyone who does not right click. Long press
 * stays with drag-to-reorder, which is why touch gets the button instead.
 */
export function BotRosterRow({
  dot,
  actions,
  children,
}: {
  dot: Dot;
  actions: BotRosterActions;
  children: ReactNode;
}): ReactElement {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const label = t("More actions for {{name}}", { name: botLabel(dot, t("Unnamed bot")) });
  return (
    <View style={styles.frame} testID={`bot-roster-frame-${dot.id}`}>
      <ContextMenu>
        <ContextMenuTrigger contextOnly enabledOnMobile={false} style={styles.rowSlot}>
          {children}
        </ContextMenuTrigger>
        <RosterMenuSurface dot={dot} actions={actions} />
      </ContextMenu>
      <MenuRoot compactMode="sheet">
        <MenuTrigger
          accessibilityRole="button"
          accessibilityLabel={label}
          style={compact ? styles.moreTouch : styles.more}
          testID={`bot-roster-more-${dot.id}`}
        >
          <MoreHorizontal size={16} color={styles.moreIcon.color} />
        </MenuTrigger>
        <RosterMenuSurface dot={dot} actions={actions} />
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
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
