import { useCallback, useMemo } from "react";
import { Text, View, type PressableStateCallbackType } from "react-native";
import { useTranslation } from "react-i18next";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import { DotMascot } from "../mascot";
import { botChatLabel } from "../project-board/model";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";
import { ReasonLine, reasonText } from "./roster-parts";
import { rosterStyles } from "./roster-styles";
import type { TeamChat } from "./team-chats-model";
import { TeamRowButton } from "./team-row";

const SHOWN_MEMBERS = 7;

/** A team on a phone, drawn as a card with its members under it. */
function TeamChatCard({ team, open }: { team: TeamChat; open(projectId: string): void }) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const { project, coordinator, members, draft, chat } = team;
  const name = project.name.trim() || t("Untitled project");
  const item = useMemo(
    () => (coordinator ? { ...team, dot: coordinator } : null),
    [team, coordinator],
  );
  const reason = item ? reasonText(t, item) : null;
  let secondary = members.length ? t("Start a conversation") : t("No bots yet");
  if (draft) secondary = t("Draft: {{text}}", { text: draft });
  else if (chat) secondary = botChatLabel(chat.title, coordinator?.name.trim() ?? "", t);
  const time = team.bucket === "ready" && !draft && chat ? new Date(chat.createdAt) : null;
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
      {face ? <DotMascot identity={face.id} size={48} /> : <View style={rosterStyles.teamNoFace} />}
      <View style={rosterStyles.teamBody}>
        <Text style={rosterStyles.cardName} numberOfLines={2} ellipsizeMode="tail">
          {name}
        </Text>
        {item && reason ? <ReasonLine item={item} text={reason} /> : null}
        <Text style={styles.botRowSecondary} numberOfLines={2} ellipsizeMode="tail">
          {secondary}
          {time ? ` · ${time.toLocaleDateString()}` : ""}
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

function TeamChatRow({
  team,
  divided,
  open,
}: {
  team: TeamChat;
  divided: boolean;
  open(projectId: string): void;
}) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const { project, coordinator, members, draft, chat } = team;
  const name = project.name.trim() || t("Untitled project");
  const item = useMemo(
    () => (coordinator ? { ...team, dot: coordinator } : null),
    [team, coordinator],
  );
  const reason = item ? reasonText(t, item) : null;
  let secondary = members.length
    ? t("botsHome.startConversation", { defaultValue: "Start a conversation" })
    : t("botsHome.teamEmpty", { defaultValue: "No bots yet" });
  if (draft) secondary = t("botsHome.draft", { text: draft, defaultValue: "Draft: {{text}}" });
  else if (chat) secondary = botChatLabel(chat.title, coordinator?.name.trim() ?? "", t);
  const time = team.bucket === "ready" && !draft && chat ? new Date(chat.createdAt) : null;
  const press = useCallback(() => open(project.id), [open, project.id]);
  // The Coordinator speaks for the team; without one yet, the first member does.
  const face = coordinator ?? members[0];
  const label = t("botsHome.openProject", { name, defaultValue: "Open project {{name}}" });
  return (
    <TeamRowButton
      faceId={face?.id ?? null}
      members={members}
      membersTestID={`bot-team-members-${project.id}`}
      divided={divided}
      onPress={press}
      accessibilityLabel={reason ? `${label}. ${reason}` : label}
      testID={`bot-overview-project-${project.id}`}
    >
      <Text style={rosterStyles.cardName} numberOfLines={2} ellipsizeMode="tail">
        {name}
      </Text>
      {item && reason ? <ReasonLine item={item} text={reason} /> : null}
      <Text style={styles.botRowSecondary} numberOfLines={2} ellipsizeMode="tail">
        {secondary}
        {time ? ` · ${time.toLocaleDateString()}` : ""}
      </Text>
    </TeamRowButton>
  );
}
/** Every project's team chat, drawn with the Coordinator's and members' saved pets and icons. */
export function TeamChats({
  teams,
  open,
}: {
  teams: readonly TeamChat[];
  open(projectId: string): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  if (!teams.length) return null;
  return (
    <View style={hubStyles.section} testID="bot-overview-projects">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("botsPets.roster.teamChats", { defaultValue: "Team chats" })}
        </Text>
        <Text style={hubStyles.sectionCount}>{teams.length}</Text>
      </View>
      {compact ? (
        <View style={rosterStyles.grid}>
          {teams.map((team) => (
            <TeamChatCard key={team.project.id} team={team} open={open} />
          ))}
        </View>
      ) : (
        <View style={hubStyles.needsCard}>
          {teams.map((team, index) => (
            <TeamChatRow key={team.project.id} team={team} divided={index > 0} open={open} />
          ))}
        </View>
      )}
    </View>
  );
}
