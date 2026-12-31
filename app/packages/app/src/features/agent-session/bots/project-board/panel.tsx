import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ScrollView, Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import UserPlus from "lucide-react-native/icons/user-plus";
import X from "lucide-react-native/icons/x";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Combobox } from "@/components/ui/combobox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { Button } from "@/components/ui/button";
import { controlIconSize } from "@/components/ui/control-geometry";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SearchField } from "@/components/ui/search-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { SelectField } from "@/components/ui/select-field";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import type { DotsWorkspaceActions, SpecialistSettingsGroup } from "../dot-home";
import { DotMascot } from "../mascot";
import type { Dot, DotsData, BotsProject } from "../model";
import {
  addBotsProject,
  addProjectSpace,
  assignProjectBot,
  editBotsProject,
  removeBotsProject,
  setDefaultSpace,
} from "../actions";
import { TeamExtras } from "../bot-extras/team-extras";
import { projectCoordinatorId, botRoleSummary, projectBotRows, projectSummary } from "./model";
import { styles } from "./styles";

export interface ProjectBoardProps {
  data: DotsData;
  actions: DotsWorkspaceActions;
  active: boolean;
  selectDot(id: string): void;
  editDot(id: string, group?: SpecialistSettingsGroup): void;
  selectSpace(id: string): void;
  openProject?(spaceId: string): void;
  /** Opens the project's shared room (bots and Space) when it has a Space. */
  openProjectRoom?(projectId: string): void;
  /**
   * `selectSpace` shows the Space over these settings, so they stay open under it. Without it the
   * Space is somewhere else and the settings close on the way there.
   */
  spaceOpensOver?: boolean;
  /** Open this project's settings once (a project just created from the sidebar). */
  settingsRequest?: string | null;
  settingsRequestHandled?(): void;
}

const ThemedCheck = withUnistyles(Check);
const checkMapping = (theme: Theme) => ({ color: theme.colors.accent });
const ThemedCheckOnAccent = withUnistyles(Check);
const checkOnAccentMapping = (theme: Theme) => ({ color: theme.colors.accentForeground });
const ThemedX = withUnistyles(X);
const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedChevronRight = withUnistyles(ChevronRight);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

function ProjectRow({
  project,
  data,
  active,
  selected,
  open,
  settings,
}: {
  project: BotsProject;
  data: DotsData;
  active: boolean;
  selected: boolean;
  open(project: BotsProject): void;
  settings(id: string): void;
}) {
  const { t } = useTranslation();
  const summary = useMemo(() => projectSummary(data, project), [data, project]);
  const state = useMemo(() => ({ selected }), [selected]);
  const name = project.name.trim() || t("Unnamed project");
  const preview = useMemo(() => {
    if (summary.latestChat) return summary.latestChat.title.trim() || t("Untitled conversation");
    if (summary.draft) return t("Unsent draft: {{task}}", { task: summary.draft });
    if (summary.memberCount)
      return summary.members.map((dot) => dot.name.trim() || t("Unnamed bot")).join(", ");
    return t("No bots assigned");
  }, [summary, t]);
  const count =
    summary.memberCount === 1 ? t("1 bot") : t("{{count}} bots", { count: summary.memberCount });
  const onPress = useCallback(() => open(project), [open, project]);
  const onSettings = useCallback(() => settings(project.id), [settings, project.id]);
  const bodyStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [styles.projectBody, pressed && styles.selected],
    [],
  );
  const avatarIds = summary.members.slice(0, 2).map((dot) => dot.id);
  return (
    <View
      style={[styles.projectRow, selected && styles.projectRowSelected]}
      testID={`bot-project-${project.id}`}
    >
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={t(
          project.spaceId ? "Open project room: {{name}}" : "Set up project: {{name}}",
          { name },
        )}
        accessibilityState={state}
        disabled={!active}
        onPress={onPress}
        style={bodyStyle}
      >
        <View style={styles.avatarRow}>
          {avatarIds.length ? (
            avatarIds.map((id) => <DotMascot key={id} identity={id} small />)
          ) : (
            <DotMascot identity={project.id} small />
          )}
        </View>
        <View style={styles.projectText}>
          <Text style={styles.projectName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {preview}
          </Text>
        </View>
      </PressHighlight>
      <View style={styles.projectActions}>
        {selected && <ThemedCheck size={controlIconSize.sm} uniProps={checkMapping} />}
        <Text style={styles.muted} numberOfLines={1}>
          {count}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={MoreHorizontal}
          accessibilityLabel={t("Project settings: {{name}}", { name })}
          disabled={!active}
          onPress={onSettings}
        />
      </View>
    </View>
  );
}

export function ProjectBoard(props: ProjectBoardProps) {
  const { data, actions, active, selectSpace, openProject, openProjectRoom } = props;
  const { t } = useTranslation();
  const projects = data.projects ?? [];
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const settingsProject = projects.find((entry) => entry.id === settingsId) ?? null;
  const { settingsRequest, settingsRequestHandled } = props;
  const requestedProjectExists = projects.some((entry) => entry.id === settingsRequest);
  useEffect(() => {
    if (!settingsRequest || !requestedProjectExists) return;
    setSettingsId(settingsRequest);
    settingsRequestHandled?.();
  }, [settingsRequest, settingsRequestHandled, requestedProjectExists]);
  const create = useCallback(async () => {
    if (!active) return;
    const confirmed = await actions.confirm({
      title: t("Create project?"),
      message: t("This creates a new project with its own new Space."),
      confirmLabel: t("Create project"),
      destructive: false,
    });
    if (!confirmed) return;
    const id = actions.createId();
    const spaceId = actions.createId();
    if (actions.change((current) => addBotsProject(current, id, spaceId))) setSettingsId(id);
  }, [active, actions, t]);
  const select = useCallback(
    (id: string) => {
      if (!active) return false;
      if (data.selectedProjectId === id) return true;
      return actions.change((current) => ({ ...current, selectedProjectId: id }));
    },
    [active, actions, data.selectedProjectId],
  );
  const openRoom = useCallback(
    (project: BotsProject) => {
      if (!select(project.id)) return;
      if (!project.spaceId) {
        setSettingsId(project.id);
        return;
      }
      if (openProjectRoom) openProjectRoom(project.id);
      else if (openProject) openProject(project.spaceId);
      else selectSpace(project.spaceId);
    },
    [select, openProject, openProjectRoom, selectSpace],
  );
  const openSettings = useCallback(
    (id: string) => {
      if (select(id)) setSettingsId(id);
    },
    [select],
  );
  const closeSettings = useCallback(() => setSettingsId(null), []);
  const settingsHeader = useMemo(() => ({ title: t("Project settings") }), [t]);
  return (
    <>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.between}>
          <Text accessibilityRole="header" style={styles.title}>
            {t("Projects")}
          </Text>
          <Button
            leftIcon={Plus}
            size="sm"
            disabled={!active || projects.length >= 64}
            onPress={create}
          >
            {t("New project")}
          </Button>
        </View>
        {projects.length >= 64 && (
          <Text style={styles.muted}>{t("Project limit reached (64)")}</Text>
        )}
        {projects.length ? (
          <View style={styles.projectList} testID="bot-project-list">
            {projects.map((entry) => (
              <ProjectRow
                key={entry.id}
                project={entry}
                data={data}
                active={active}
                selected={entry.id === data.selectedProjectId}
                open={openRoom}
                settings={openSettings}
              />
            ))}
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.text}>{t("No Bots projects yet")}</Text>
            <Text style={styles.muted}>
              {t("Create a project to give your bots a shared Space.")}
            </Text>
          </View>
        )}
      </ScrollView>
      <AdaptiveModalSheet
        visible={Boolean(settingsProject)}
        onClose={closeSettings}
        header={settingsHeader}
      >
        {settingsProject && (
          <BotsProjectSettings
            key={settingsProject.id}
            {...props}
            project={settingsProject}
            close={closeSettings}
          />
        )}
      </AdaptiveModalSheet>
    </>
  );
}

function OrgChartRoot({
  data,
  project,
  active,
  editDot,
}: {
  data: DotsData;
  project: BotsProject;
  active: boolean;
  editDot(id: string, group?: SpecialistSettingsGroup): void;
}) {
  const { t } = useTranslation();
  const coordinator = data.dots.find((dot) => dot.id === projectCoordinatorId(project.id));
  const name =
    coordinator?.name.trim() ||
    t("{{name}} Coordinator", {
      name: project.name.trim() || t("Untitled project"),
    });
  const edit = useCallback(() => {
    if (coordinator) editDot(coordinator.id);
  }, [coordinator, editDot]);
  return (
    <View style={styles.orgRoot} testID="bot-project-org-coordinator">
      <DotMascot identity={coordinator?.id ?? project.id} small />
      <View style={styles.textColumn}>
        <Text style={styles.text}>{name}</Text>
        <Text style={styles.muted}>{t("Coordinates this project's bots")}</Text>
      </View>
      {coordinator ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={!active}
          accessibilityLabel={t("Edit coordinator role")}
          onPress={edit}
        >
          {t("Edit role")}
        </Button>
      ) : null}
    </View>
  );
}

function OrgChartBot({
  dot,
  project,
  data,
  actions,
  active,
  editDot,
  selectDot,
}: {
  dot: Dot;
  project: BotsProject;
  data: DotsData;
  actions: DotsWorkspaceActions;
  active: boolean;
  editDot(id: string, group?: SpecialistSettingsGroup): void;
  selectDot(id: string): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const row = projectBotRows(data, project).find((entry) => entry.dot.id === dot.id)!;
  const { latestChat, taskDraft, spaceState } = row;
  const name = dot.name.trim() || t("Unnamed bot");
  const role = botRoleSummary(dot.instructions);
  const handlers = useMemo(
    () => ({
      open: () => {
        if (active) selectDot(dot.id);
      },
      edit: () => {
        if (active) editDot(dot.id);
      },
      remove: () => {
        if (active)
          actions.change((current) => assignProjectBot(current, project.id, dot.id, false));
      },
      useSpace: () => {
        if (active) actions.change((current) => setDefaultSpace(current, dot.id, project.spaceId));
      },
      access: () => {
        if (active) editDot(dot.id, "spaces");
      },
      conversation: () => {
        if (active && latestChat) actions.openChat?.(latestChat);
      },
      tasks: () => {
        if (active && latestChat) actions.responsibilities?.(dot.id, latestChat.draftId);
      },
    }),
    [active, selectDot, editDot, actions, dot.id, project.id, project.spaceId, latestChat],
  );
  const hasTaskTarget = !!(latestChat?.agentId && latestChat.serverId && latestChat.workspaceId);
  return (
    <View style={styles.orgEntry} testID={`bot-project-org-bot-${dot.id}`}>
      <View style={[styles.assignment, styles.orgMember]}>
        <DotMascot identity={dot.id} small />
        <View style={styles.textColumn}>
          <Text style={styles.text} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {role || t("No role yet")}
          </Text>
        </View>
        <DropdownMenu>
          <ToolbarButton
            kind="menu"
            compact={compact}
            disabled={!active}
            label={t("Bot actions: {{name}}", { name })}
          >
            <ThemedMore size={controlIconSize.sm} uniProps={mutedIconMapping} />
          </ToolbarButton>
          <DropdownMenuContent>
            <DropdownMenuItem onSelect={handlers.open}>{t("Open bot")}</DropdownMenuItem>
            <DropdownMenuItem onSelect={handlers.edit}>
              {t("Edit {{name}} role", { name })}
            </DropdownMenuItem>
            {!!actions.openChat && latestChat && (
              <DropdownMenuItem onSelect={handlers.conversation}>
                {t("Open conversation")}
              </DropdownMenuItem>
            )}
            {!!actions.responsibilities && hasTaskTarget && (
              <DropdownMenuItem onSelect={handlers.tasks}>{t("View tasks")}</DropdownMenuItem>
            )}
            {spaceState === "available" && (
              <DropdownMenuItem onSelect={handlers.useSpace}>
                {t("Use project Space")}
              </DropdownMenuItem>
            )}
            {spaceState === "needs-access" && (
              <DropdownMenuItem onSelect={handlers.access}>
                {t("Review Space access")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={handlers.remove}>
              {t("Remove bot from project")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      {!!taskDraft.trim() && (
        <Text style={styles.muted} numberOfLines={3}>
          {t("Unsent draft: {{task}}", { task: taskDraft })}
        </Text>
      )}
      {latestChat && (
        <Text style={styles.muted} numberOfLines={2}>
          {t("Latest conversation: {{title}}", {
            title: latestChat.title || t("Untitled conversation"),
          })}
        </Text>
      )}
      {/* With no project Space the question is asked once, below, not on every Bot. */}
      {spaceState === "no-space" ? null : (
        <Text style={styles.muted}>{t(SPACE_STATUS[spaceState])}</Text>
      )}
    </View>
  );
}

function BotPickerRow({
  dot,
  assigned,
  active,
  onToggle,
}: {
  dot: Dot;
  assigned: boolean;
  active: boolean;
  onToggle(id: string, next: boolean): void;
}) {
  const { t } = useTranslation();
  const name = dot.name.trim() || t("Unnamed bot");
  const role = botRoleSummary(dot.instructions);
  const state = useMemo(() => ({ checked: assigned, disabled: !active }), [assigned, active]);
  const press = useCallback(() => onToggle(dot.id, !assigned), [onToggle, dot.id, assigned]);
  const rowStyle = useCallback(
    ({ pressed }: PressableStateCallbackType) => [styles.pickerRow, pressed && styles.selected],
    [],
  );
  return (
    <PressHighlight
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={state}
      disabled={!active}
      onPress={press}
      style={rowStyle}
      testID={`bot-project-picker-bot-${dot.id}`}
    >
      <DotMascot identity={dot.id} small />
      <View style={styles.textColumn}>
        <Text style={styles.text}>{name}</Text>
        <Text style={styles.muted} numberOfLines={1}>
          {role || t("No role yet")}
        </Text>
      </View>
      <View style={[styles.checkCircle, assigned && styles.checkCircleOn]}>
        {assigned && (
          <ThemedCheckOnAccent size={controlIconSize.sm} uniProps={checkOnAccentMapping} />
        )}
      </View>
    </PressHighlight>
  );
}

function MemberChip({
  dot,
  active,
  onToggle,
}: {
  dot: Dot;
  active: boolean;
  onToggle(id: string, next: boolean): void;
}) {
  const { t } = useTranslation();
  const name = dot.name.trim() || t("Unnamed bot");
  const press = useCallback(() => onToggle(dot.id, false), [onToggle, dot.id]);
  return (
    <PressHighlight
      accessibilityRole="button"
      disabled={!active}
      onPress={press}
      style={styles.chip}
    >
      <DotMascot identity={dot.id} small />
      <Text style={styles.text} numberOfLines={1}>
        {name}
      </Text>
      <ThemedX size={controlIconSize.sm} uniProps={mutedIconMapping} />
    </PressHighlight>
  );
}

/** Group-chat style member picker: search, tick bots to add them, untick to remove. */
function BotPicker({
  data,
  project,
  actions,
  active,
  onClose,
}: {
  data: DotsData;
  project: BotsProject;
  actions: DotsWorkspaceActions;
  active: boolean;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const toggle = useCallback(
    (dotId: string, next: boolean) => {
      if (active) actions.change((current) => assignProjectBot(current, project.id, dotId, next));
    },
    [active, actions, project.id],
  );
  const needle = query.trim().toLowerCase();
  const matches = data.dots.filter(
    (dot) =>
      !needle ||
      dot.name.toLowerCase().includes(needle) ||
      botRoleSummary(dot.instructions).toLowerCase().includes(needle),
  );
  const members = data.dots.filter((dot) => project.dotIds.includes(dot.id));
  return (
    <View style={styles.detail} testID="bot-project-bot-picker">
      <View style={styles.between}>
        <Text accessibilityRole="header" style={styles.title}>
          {t("Add bots")}
        </Text>
        <Button size="sm" onPress={onClose}>
          {t("Done")}
        </Button>
      </View>
      <SearchField
        size="md"
        fullWidth
        value={query}
        placeholder={t("Search bots")}
        clearAccessibilityLabel={t("Clear search")}
        editable={active}
        onChangeText={setQuery}
      />
      {!!members.length && (
        <View style={styles.chipRow} testID="bot-project-picker-members">
          {members.map((dot) => (
            <MemberChip key={dot.id} dot={dot} active={active} onToggle={toggle} />
          ))}
        </View>
      )}
      <Text style={styles.subheading}>
        {members.length === 1
          ? t("1 bot in this project")
          : t("{{count}} bots in this project", { count: members.length })}
      </Text>
      {matches.length ? (
        matches.map((dot) => (
          <BotPickerRow
            key={dot.id}
            dot={dot}
            assigned={project.dotIds.includes(dot.id)}
            active={active}
            onToggle={toggle}
          />
        ))
      ) : (
        <Text style={styles.muted}>{t("No matching bots")}</Text>
      )}
    </View>
  );
}

const SPACE_STATUS = {
  default: "Default Space for future chats",
  available: "Project Space available; choose it for future chats",
  "needs-access": "Project Space needs access in bot settings",
  "no-space": "Choose a project Space",
} as const;

/**
 * The project Space and how many pages it has. Pressing it opens the Space; a project without one
 * gets the Project Space choices instead.
 */
function ProjectSpaceRow({
  pageCount,
  options,
  disabled,
  open,
  choose,
}: {
  /** Null while the project has no Space. */
  pageCount: number | null;
  options: { id: string; value: string; label: string }[];
  disabled: boolean;
  open(): void;
  choose(spaceId: string): void;
}) {
  const { t } = useTranslation();
  const anchor = useRef<View>(null);
  const [choosing, setChoosing] = useState(false);
  let value = t("Choose a Space");
  if (pageCount === 1) value = t("1 page");
  else if (pageCount !== null) value = t("{{count}} pages", { count: pageCount });
  const press = useCallback(() => {
    if (pageCount === null) setChoosing(true);
    else open();
  }, [pageCount, open]);
  const select = useCallback(
    (id: string) => {
      const option = options.find((entry) => entry.id === id);
      setChoosing(false);
      if (option) choose(option.value);
    },
    [options, choose],
  );
  return (
    <View ref={anchor} collapsable={false}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel={`${t("Space")}, ${value}`}
        disabled={disabled}
        onPress={press}
        style={styles.spaceRow}
        testID="bot-project-space-row"
      >
        <Text style={styles.spaceRowLabel}>{t("Space")}</Text>
        <View style={styles.spaceRowTrailing}>
          <Text style={styles.muted} numberOfLines={1}>
            {value}
          </Text>
          <ThemedChevronRight size={controlIconSize.sm} uniProps={mutedIconMapping} />
        </View>
      </PressHighlight>
      {pageCount === null && (
        <Combobox
          options={options}
          value=""
          onSelect={select}
          open={choosing}
          onOpenChange={setChoosing}
          anchorRef={anchor}
          title={t("Project Space")}
          searchable
          emptyText={t("No Spaces")}
        />
      )}
    </View>
  );
}

export function BotsProjectSettings(
  props: ProjectBoardProps & {
    project: BotsProject;
    close(): void;
    /** Show the Space row under the org chart, as the project room's sidebar does. */
    spaceRow?: boolean;
    /** Sections shown directly after the project's name and Space. */
    afterIdentity?: ReactNode;
    /** Sections shown last, above Remove project, which always ends the page. */
    beforeRemove?: ReactNode;
  },
) {
  const { data, actions, active, project, selectSpace, close, spaceOpensOver } = props;
  const { afterIdentity, beforeRemove } = props;
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const latest = useRef({ active, data, mounted: false });
  latest.current.active = active;
  latest.current.data = data;
  useEffect(() => {
    const lifecycle = latest.current;
    lifecycle.mounted = true;
    return () => {
      lifecycle.mounted = false;
    };
  }, []);
  const [removing, setRemoving] = useState(false);
  const removePending = useRef(false);
  const [notice, setNotice] = useState("");
  const space = data.spaces.find((entry) => entry.id === project.spaceId);
  const assignedDots = data.dots.filter((dot) => project.dotIds.includes(dot.id));
  const [picking, setPicking] = useState(false);
  const openPicker = useCallback(() => setPicking(true), []);
  const closePicker = useCallback(() => setPicking(false), []);
  const options = useMemo(
    () => [
      { id: "none", value: "", label: t("New Space") },
      ...data.spaces.map((entry) => ({
        id: entry.id,
        value: entry.id,
        label: entry.name || t("Unnamed Space"),
      })),
    ],
    [data.spaces, t],
  );
  const display = useMemo(() => ({ label: space?.name || t("New Space") }), [space?.name, t]);
  const changeName = useCallback(
    (name: string) => {
      if (active) actions.change((current) => editBotsProject(current, project.id, { name }));
    },
    [active, actions, project.id],
  );
  const changeSpace = useCallback(
    (spaceId: string) => {
      if (!active) return;
      if (!spaceId) {
        // Choosing "New Space" creates one; a project is never left without a Space.
        const created = actions.createId();
        actions.change((current) => addProjectSpace(current, project.id, created));
        return;
      }
      actions.change((current) => editBotsProject(current, project.id, { spaceId }));
    },
    [active, actions, project.id],
  );
  const openSpace = useCallback(() => {
    if (active && space) {
      // The room draws the Space's modal from the pane holding these settings.
      if (!spaceOpensOver) close();
      selectSpace(space.id);
    }
  }, [active, space, selectSpace, close, spaceOpensOver]);
  const remove = useCallback(async () => {
    if (!active || removePending.current) return;
    removePending.current = true;
    setRemoving(true);
    setNotice("");
    try {
      const confirmed = await actions.confirm({
        title: t("Remove Bots project?"),
        message: t(
          "Bots, Spaces, task drafts and conversations are kept. Only this project grouping is removed.",
        ),
        confirmLabel: t("Remove project"),
        destructive: true,
      });
      if (
        confirmed &&
        latest.current.mounted &&
        latest.current.active &&
        latest.current.data.projects?.some((entry) => entry.id === project.id)
      ) {
        actions.change((current) => removeBotsProject(current, project.id));
        close();
      }
    } catch {
      if (latest.current.mounted)
        setNotice(t("Could not remove project. Retry. DOTS_EDIT_INVALID"));
    } finally {
      removePending.current = false;
      if (latest.current.mounted) setRemoving(false);
    }
  }, [active, actions, project.id, t, close]);
  if (picking)
    return (
      <>
        <BotPicker
          data={data}
          project={project}
          actions={actions}
          active={active}
          onClose={closePicker}
        />
        {afterIdentity}
        {beforeRemove}
      </>
    );
  return (
    <View style={styles.detail}>
      <SettingsSection title={t("Org chart")}>
        <OrgChartRoot data={data} project={project} active={active} editDot={props.editDot} />
        {!data.dots.length && (
          <Text style={styles.muted}>{t("Create a bot in Bots to assign it here")}</Text>
        )}
        {!!assignedDots.length && (
          <View style={styles.orgChildren}>
            {assignedDots.map((dot) => (
              <OrgChartBot
                key={dot.id}
                dot={dot}
                project={project}
                data={data}
                selectDot={props.selectDot}
                actions={actions}
                active={active}
                editDot={props.editDot}
              />
            ))}
          </View>
        )}
        {!!data.dots.length && (
          <Button
            size="sm"
            variant="outline"
            leftIcon={UserPlus}
            disabled={!active}
            onPress={openPicker}
          >
            {t("Add bots")}
          </Button>
        )}
      </SettingsSection>
      <TeamExtras project={project} data={data} active={active} />
      {props.spaceRow && (
        <ProjectSpaceRow
          pageCount={space ? data.pages.filter((page) => page.spaceId === space.id).length : null}
          options={options}
          disabled={!active}
          open={openSpace}
          choose={changeSpace}
        />
      )}
      <Field label={t("Project name")}>
        <FormTextInput
          size={size}
          initialValue={project.name}
          accessibilityLabel={t("Bots project name")}
          editable={active}
          maxLength={160}
          onChangeText={changeName}
        />
      </Field>
      {!project.spaceId && !props.spaceRow && (
        <Text style={styles.chooseSpace}>{t("Choose a project Space")}</Text>
      )}
      {props.spaceRow && !space ? null : (
        <SelectField
          size={size}
          label={t("Project Space")}
          value={project.spaceId ?? ""}
          selectedDisplay={display}
          options={options}
          placeholder={t("Choose a Space")}
          emptyText={t("No Spaces")}
          searchable
          disabled={!active}
          onChange={changeSpace}
        />
      )}
      {!!space && !props.spaceRow && (
        <Button size="sm" variant="ghost" disabled={!active} onPress={openSpace}>
          {t("Open project Space")}
        </Button>
      )}
      {afterIdentity}
      {actions.renderProjectTasks?.(project, active)}
      {beforeRemove}
      <Button variant="outline" size="sm" disabled={!active || removing} onPress={remove}>
        {t(removing ? "Removing..." : "Remove project")}
      </Button>
      {!!notice && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {notice}
        </Text>
      )}
    </View>
  );
}
