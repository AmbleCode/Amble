import { useCallback, useMemo } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useBotsStrings } from "../kit/strings";
import { StatusIcon } from "@/components/status-icon";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DotMascot } from "../mascot";
import { UnreadDot } from "../unread-dot";
import { botChatLabel } from "../project-board/model";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";
import { ReasonLine, hubStatusBucket, reasonText } from "./roster-parts";
import { rosterStyles } from "./roster-styles";
import { chatDateLabel, type TeamChat } from "./team-chats-model";

const SHOWN_MEMBERS = 7;

function secondaryLine(
  { coordinator, members, draft, chat }: TeamChat,
  t: ReturnType<typeof useBotsStrings>["t"],
): string {
  if (draft) return t("Draft: {{text}}", { text: draft });
  if (chat) return botChatLabel(chat.title, coordinator?.name.trim() ?? "", t);
  return members.length ? t("Start a conversation") : t("No bots yet");
}

function TeamChatCard({
  team,
  open,
  unread,
}: {
  team: TeamChat;
  open(projectId: string): void;
  unread?: boolean;
}) {
  const { t } = useBotsStrings();
  const styles = useChordsStyles();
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
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [
      rosterStyles.teamCard,
      team.reason === "approval" && [hubStyles.card, hubStyles.cardApproval],
      team.reason === "failed" && [hubStyles.card, hubStyles.cardFailed],
      pressed && styles.selected,
    ],
    [team.reason, styles],
  );
  // The Coordinator speaks for the team; without one yet, the first member does.
  const face = coordinator ?? members[0];
  const label = t("Open project {{name}}", { name });
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={reason ? `${label}. ${reason}` : label}
      onPress={press}
      style={style}
      testID={`bot-overview-project-${project.id}`}
    >
      <View style={rosterStyles.faceWrap}>
        <StatusIcon
          statusBucket={item ? hubStatusBucket(item.reason) : null}
          size={48}
          backdrop="surface1"
        >
          {face ? (
            <DotMascot identity={face.id} size={48} />
          ) : (
            <View style={rosterStyles.teamNoFace} />
          )}
        </StatusIcon>
        {unread ? <UnreadDot testID={`bot-room-unread-${project.id}`} /> : null}
      </View>
      <View style={rosterStyles.teamBody}>
        <Text style={rosterStyles.cardName} numberOfLines={2} ellipsizeMode="tail">
          {name}
        </Text>
        {item && reason ? <ReasonLine item={item} text={reason} /> : null}
        <Text style={styles.botRowSecondary} numberOfLines={2} ellipsizeMode="tail">
          {secondary}
          {time ? ` · ${time}` : ""}
        </Text>
        {members.length > 0 && (
          <View style={rosterStyles.teamMembers} testID={`bot-team-members-${project.id}`}>
            {members.slice(0, SHOWN_MEMBERS).map((member) => (
              <DotMascot key={member.id} identity={member.id} size={28} />
            ))}
            {members.length > SHOWN_MEMBERS && (
              <Text style={styles.botRowSecondary}>+{members.length - SHOWN_MEMBERS}</Text>
            )}
          </View>
        )}
      </View>
    </PressHighlight>
  );
}

/** Every project's team chat, drawn with the Coordinator's and members' saved pets and icons. */
export function TeamChats({
  teams,
  open,
  unreadRoomIds,
}: {
  teams: readonly TeamChat[];
  open(projectId: string): void;
  unreadRoomIds?: ReadonlySet<string>;
}) {
  const { t } = useBotsStrings();
  if (!teams.length) return null;
  return (
    <View style={hubStyles.section} testID="bot-overview-projects">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("botsPets.roster.teamChats", { defaultValue: "Team chats" })}
        </Text>
        <Text style={hubStyles.sectionCount}>{teams.length}</Text>
      </View>
      <View style={rosterStyles.grid}>
        {teams.map((team) => (
          <TeamChatCard
            key={team.project.id}
            team={team}
            open={open}
            unread={unreadRoomIds?.has(team.project.id) ?? false}
          />
        ))}
      </View>
    </View>
  );
}
