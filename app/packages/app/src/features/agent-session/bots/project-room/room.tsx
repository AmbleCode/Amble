import { useCallback, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { PressHighlight } from "@/components/ui/press-highlight";
import { WindowChromeRegion, WindowChromeSafeArea } from "@/utils/desktop-window";
import type { DotsData, BotsProject } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import { DotMascot } from "../mascot";
import { useWorkingBotIds } from "./working";

function ProjectAvatar({
  dotId,
  name,
  openBot,
}: {
  dotId: string;
  name: string;
  openBot(dotId: string): void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => openBot(dotId), [openBot, dotId]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Open bot {{name}}", { name })}
      onPress={open}
      style={styles.avatar}
      testID={`bot-project-room-bot-${dotId}`}
    >
      <DotMascot identity={dotId} small />
    </PressHighlight>
  );
}

/**
 * A project's shared room. The header names the project and its current task and shows the bots
 * that are working now; the Coordinator conversation fills the rest. The room transcript (every
 * room Bot's replies and hand-offs, ADR-0186) is a header button of the Coordinator conversation
 * that opens a panel, so it never replaces the chat. Settings, Pages and the org chart live in the
 * project sidebar. Showing a bot grants nothing; opening one uses the existing bot selection.
 */
export function BotsProjectRoom({
  data,
  project,
  openBot,
  trailing,
  flush = false,
  children,
}: {
  data: DotsData;
  project: BotsProject;
  openBot(dotId: string): void;
  /** A control at the header's end. */
  trailing?: ReactNode;
  /** The room fills its place edge to edge; only the header is inset. */
  flush?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const working = useWorkingBotIds(data, project);
  const coordinatorId = projectCoordinatorId(project.id);
  // The task is the Coordinator's newest conversation title, when it says more than the bot's name.
  const coordinator = data.dots.find((dot) => dot.id === coordinatorId);
  const latest = data.chats
    .filter((chat) => chat.dotId === coordinatorId)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const task = latest?.title.trim() ?? "";
  const taskLabel =
    task && task.toLowerCase() !== coordinator?.name.trim().toLowerCase() ? task : "";
  // With nothing running, the Coordinator stands for the room so the header never looks empty.
  const shown = [coordinatorId, ...project.dotIds]
    .filter((id, index, ids) => ids.indexOf(id) === index && data.dots.some((dot) => dot.id === id))
    .filter((id) => working.has(id));
  const avatarIds = shown.length
    ? shown
    : data.dots.some((dot) => dot.id === coordinatorId)
      ? [coordinatorId]
      : [];
  const header = (
    <View style={flush ? styles.flushHeader : styles.header} testID="bot-project-room-header">
      <View style={styles.avatars} testID="bot-project-room-working">
        {avatarIds.map((id, index) => (
          <View key={id} style={index ? styles.avatarOverlap : undefined}>
            <ProjectAvatar
              dotId={id}
              name={data.dots.find((dot) => dot.id === id)?.name.trim() || t("Unnamed bot")}
              openBot={openBot}
            />
          </View>
        ))}
      </View>
      <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
        {project.name.trim() || t("Untitled project")}
      </Text>
      {taskLabel ? (
        <Text style={styles.task} numberOfLines={1} testID="bot-project-room-task">
          {taskLabel}
        </Text>
      ) : null}
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
    </View>
  );
  // A room filling its place is the top of the window: its header keeps clear of the window
  // controls, and nothing under the header needs to.
  return (
    <View style={flush ? styles.flushRoot : styles.root} testID="bot-project-room">
      {flush ? <WindowChromeSafeArea placement="inline">{header}</WindowChromeSafeArea> : header}
      <View style={styles.space}>
        {flush ? <WindowChromeRegion corners="none">{children}</WindowChromeRegion> : children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, gap: theme.spacing[3], padding: theme.spacing[4] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  flushRoot: { flex: 1, minHeight: 0 },
  flushHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  trailing: { marginLeft: "auto", flexShrink: 1, minWidth: 0 },
  avatars: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  avatar: { borderRadius: theme.borderRadius.full },
  avatarOverlap: { marginLeft: -theme.spacing[1] },
  name: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  task: { flexShrink: 1, color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  space: { flex: 1, minHeight: 0 },
}));
