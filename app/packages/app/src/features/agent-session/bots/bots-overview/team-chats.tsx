import { useCallback, useMemo } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Plus from "lucide-react-native/icons/plus";
import { useBotsStrings } from "../kit/strings";
import { Button } from "@/components/ui/button";
import { controlIconSize } from "@/components/ui/control-geometry";
import {
  MenuHint,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuSurface,
  MenuTrigger,
} from "@/components/ui/menu";
import { useIsCompactFormFactor } from "@/constants/layout";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import type { Theme } from "@/styles/theme";
import type { BotsProject } from "../model";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { gridCell, gridStyles } from "./grid-styles";
import { hubStyles } from "./hub-styles";
import { reasonText } from "./roster-parts";
import { chatDateLabel, type TeamChat } from "./team-chats-model";
import { BotGridTile, type TileMenuProps } from "./tile";
import { tileSignal } from "./tile-model";

/** Faces a group's tile draws; the rest are counted in its menu. */
const SHOWN_MEMBERS = 4;

const ThemedPlus = withUnistyles(Plus);
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const newIcon = <ThemedPlus size={controlIconSize.sm} uniProps={foregroundMapping} />;
const menuIcon = <MoreHorizontal size={controlIconSize.sm} />;

function secondaryLine(
  { coordinator, members, draft, chat }: TeamChat,
  t: ReturnType<typeof useBotsStrings>["t"],
): string {
  if (draft) return t("Draft: {{text}}", { text: draft });
  if (chat) return botChatLabel(chat.title, coordinator?.name.trim() ?? "", t);
  return members.length ? t("Start a conversation") : t("No bots yet");
}

/** The members together, or the Coordinator where there are none. */
function GroupFace({ team, size }: { team: TeamChat; size: number }) {
  const faces = team.members.length
    ? team.members.slice(0, SHOWN_MEMBERS)
    : [team.coordinator].filter((dot) => dot !== null);
  const each = faces.length > 1 ? Math.floor(size / 2) - 2 : size;
  const box = useMemo(() => [styles.faces, { width: size, height: size }], [size]);
  return (
    <View style={box} testID={`bot-team-members-${team.project.id}`}>
      {faces.length ? (
        faces.map((member) => <DotMascot key={member.id} identity={member.id} size={each} still />)
      ) : (
        <View style={styles.noFace} />
      )}
    </View>
  );
}

function TeamChatTile({
  team,
  open,
  editProject,
  unread,
  faceSize,
  cellStyle,
}: {
  team: TeamChat;
  open(projectId: string): void;
  editProject?(projectId: string): void;
  unread?: boolean;
  faceSize: number;
  cellStyle: StyleProp<ViewStyle>;
}) {
  const { t } = useBotsStrings();
  const { project, coordinator, members, draft, chat } = team;
  const name = project.name.trim() || t("Untitled project");
  const item = useMemo(
    () => (coordinator ? { ...team, dot: coordinator } : null),
    [team, coordinator],
  );
  const reason = item ? reasonText(t, item) : null;
  const secondary = secondaryLine(team, t);
  const time = team.bucket === "ready" && !draft && chat ? chatDateLabel(chat.createdAt) : null;
  const press = useCallback(() => open(project.id), [open, project.id]);
  const edit = useCallback(() => editProject?.(project.id), [editProject, project.id]);
  const label = [t("Open project {{name}}", { name }), reason, unread ? t("Unread") : null]
    .filter(Boolean)
    .join(". ");
  const names = members.map((member) => member.name.trim()).filter(Boolean);
  const lines = [reason, time ? `${secondary} · ${time}` : secondary, names.join(", ")].filter(
    (line): line is string => Boolean(line),
  );
  const face = useMemo(() => <GroupFace team={team} size={faceSize} />, [team, faceSize]);
  const menu = (props: TileMenuProps) => (
    <MenuRoot compactMode="sheet" open={props.open} onOpenChange={props.onOpenChange}>
      <MenuTrigger
        {...props.triggerProps}
        accessibilityRole="button"
        accessibilityLabel={t("More actions for {{name}}", { name })}
        style={props.triggerStyle}
        testID={`bot-team-more-${project.id}`}
      >
        {menuIcon}
      </MenuTrigger>
      <MenuSurface sheetTitle={name} width={240} testID={`bot-team-menu-${project.id}`}>
        {lines.map((line) => (
          <MenuHint key={line}>{line}</MenuHint>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={press}>{t("Open")}</MenuItem>
        {editProject ? <MenuItem onSelect={edit}>{t("Project settings")}</MenuItem> : null}
      </MenuSurface>
    </MenuRoot>
  );
  return (
    <BotGridTile
      testID={`bot-overview-project-${project.id}`}
      name={name}
      label={label}
      face={face}
      faceSize={faceSize}
      signal={tileSignal(team)}
      unreadTestID={unread ? `bot-room-unread-${project.id}` : null}
      cellStyle={cellStyle}
      onOpen={press}
      menu={menu}
    />
  );
}

/** What says that one Bot can be held over another, while there is no group to show. */
function MergeHint() {
  const { t } = useBotsStrings();
  const { finePointer } = usePointerCapabilities();
  return (
    <View style={styles.hint} testID="bot-group-hint">
      <Text style={styles.hintText}>
        {finePointer
          ? t("Drag one Bot onto another to start a group.")
          : t("Hold one Bot, then drag it onto another to start a group.")}
      </Text>
    </View>
  );
}

/** Every project's team chat as a tile, with a way to start another. */
export function TeamChats({
  teams,
  open,
  editProject,
  newGroup,
  newProject,
  draggable = false,
  unreadRoomIds,
}: {
  teams: readonly TeamChat[];
  open(projectId: string): void;
  editProject?(projectId: string): void;
  /** Picks the members of a new group; absent where one cannot be started. */
  newGroup?(): void;
  newProject?(): void;
  /** The Bots on the page can be held over one another. */
  draggable?: boolean;
  unreadRoomIds?: ReadonlySet<BotsProject["id"]>;
}) {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  if (!teams.length && !newGroup && !newProject) return null;
  const cell = gridCell(compact, teams.length);
  return (
    <View style={hubStyles.section} testID="bot-overview-projects">
      <View style={styles.header}>
        <View style={hubStyles.sectionHeader}>
          <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
            {t("botsPets.roster.teamChats", { defaultValue: "Team chats" })}
          </Text>
          {teams.length ? <Text style={hubStyles.sectionCount}>{teams.length}</Text> : null}
        </View>
        <View style={styles.actions}>
          {newGroup ? (
            <Button
              size={compact ? "md" : "sm"}
              variant="ghost"
              style={compact ? hubStyles.touch : undefined}
              leftIcon={newIcon}
              onPress={newGroup}
              testID="bot-new-group"
            >
              {t("New group")}
            </Button>
          ) : null}
          {newProject ? (
            <Button
              size={compact ? "md" : "sm"}
              variant="ghost"
              style={compact ? hubStyles.touch : undefined}
              leftIcon={newIcon}
              onPress={newProject}
              testID="bot-new-project"
            >
              {t("New project")}
            </Button>
          ) : null}
        </View>
      </View>
      {teams.length ? (
        <View style={gridStyles.grid}>
          {teams.map((team) => (
            <TeamChatTile
              key={team.project.id}
              team={team}
              open={open}
              editProject={editProject}
              unread={unreadRoomIds?.has(team.project.id) ?? false}
              faceSize={cell.faceSize}
              cellStyle={cell.style}
            />
          ))}
        </View>
      ) : null}
      {!teams.length && draggable ? <MergeHint /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center" },
  faces: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    alignContent: "center",
    gap: theme.spacing[0.5],
  },
  noFace: {
    width: "100%",
    height: "100%",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  hint: {
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: theme.colors.border,
  },
  hintText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
}));
