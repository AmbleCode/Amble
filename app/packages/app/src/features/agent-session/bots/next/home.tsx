// Home in the new Bots layout (`DESIGN.md` §2, §5): the message box with its Bot selector, then
// Needs you, opened with the Bots that wait on the person, then the team chats, in one centred
// column that scrolls as one page. The message box is the current layout's own (nothing is chosen
// for the person, `@Name` also chooses, Open chat opens the Bot's chat with the message ready and
// sends nothing). Needs you is the shared screen the Needs you tab shows, so everything is answered
// there, through the same checks; Home only reads what waits.
import { ArrowLeft } from "lucide-react-native";
import { useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";
import { HomeStart } from "../bots-overview/home-start";
import { hubStyles } from "../bots-overview/hub-styles";
import { rosterStyles } from "../bots-overview/roster-styles";
import { TeamRowButton } from "../bots-overview/team-row";
import { buttonGlyph } from "../kit/components/icon";
import { botsColor } from "../kit/tokens";
import { DotMascot } from "../mascot";
import { BotMentionProvider } from "../mentions";
import type { BotMentionRouter } from "../mentions/context";
import type { DotsData } from "../model";
import { projectCoordinatorId } from "../project-board/model";
import { inboxByBot } from "../seams/api/attention";
import { queries } from "../seams/queries";
import { useLoad } from "../upstream/base/mobile/src/use-load";

const BACK = buttonGlyph(ArrowLeft);
/** Home is a reading surface: it sits in the 720 column (`DESIGN.md` §3 Widths). */
const HOME_MAX_WIDTH = 720;

/** The project each Bot belongs to, by Bot id, shown beside its name in the Bot selector. */
export function botGroupsOf(projects: DotsData["projects"]): ReadonlyMap<string, string> {
  const groups = new Map<string, string>();
  for (const project of projects ?? []) {
    const name = project.name.trim();
    if (!name) continue;
    for (const id of project.dotIds) if (!groups.has(id)) groups.set(id, name);
  }
  return groups;
}

/**
 * The message box and its Bot selector. Open chat hands the message to `continueTo`, which opens
 * that Bot's chat with it ready; nothing is sent from here.
 */
export function HomeMessage({
  data,
  continueTo,
  newBot,
}: {
  data: DotsData;
  continueTo(botId: string, text: string): void;
  newBot(): void;
}) {
  const bots = useMemo(() => data.dots.map((dot) => ({ id: dot.id, name: dot.name })), [data.dots]);
  const router = useMemo<BotMentionRouter>(() => ({ bots, route: continueTo }), [bots, continueTo]);
  const groups = useMemo(() => botGroupsOf(data.projects), [data.projects]);
  return (
    <BotMentionProvider router={router}>
      <HomeStart groups={groups} onNewBot={newBot} />
    </BotMentionProvider>
  );
}

/**
 * The Bots that wait on the person, most first, each with how many things it waits on. Pressing
 * one opens that Bot. It reads what the Needs you screen reads, so the two always agree; only
 * Bots kept on this device are listed, as only they can be opened here.
 */
export function WaitingBots({
  data,
  hostId,
  loading = false,
  showBot,
}: {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet: who waits is not known. */
  loading?: boolean;
  showBot(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const inbox = useLoad(queries.approvalInbox(), Boolean(hostId) && !loading);
  const rows = useMemo(() => {
    if (!inbox.data) return [];
    const names = new Map(data.dots.map((dot) => [dot.id, dot.name.trim() || t("Unnamed bot")]));
    return inboxByBot(inbox.data).flatMap((group) => {
      const name = names.get(group.botId);
      const count = group.approvals.length + group.questions.length;
      return name && count > 0 ? [{ botId: group.botId, name, count }] : [];
    });
  }, [data.dots, inbox.data, t]);
  if (rows.length === 0) return null;
  return (
    <View style={styles.waiting} testID="bots-next-home-waiting">
      {rows.map((row) => (
        <WaitingBot key={row.botId} {...row} open={showBot} />
      ))}
    </View>
  );
}

function WaitingBot({
  botId,
  name,
  count,
  open,
}: {
  botId: string;
  name: string;
  count: number;
  open(botId: string): void;
}) {
  const { t } = useBotsStrings();
  const press = useCallback(() => open(botId), [botId, open]);
  const face = useMemo(() => <DotMascot identity={botId} size={20} />, [botId]);
  return (
    <Button
      size="sm"
      variant="outline"
      leftIcon={face}
      onPress={press}
      accessibilityLabel={t("Open {{name}}, {{count}} waiting for you", { name, count })}
      testID={`bots-next-home-waiting-${botId}`}
    >
      {`${name} · ${count > 99 ? "99+" : count}`}
    </Button>
  );
}

/** One team: its project's name, its Coordinator, and how many things its members wait on. */
export interface TeamRow {
  projectId: string;
  name: string;
  coordinator: string | null;
  /** The Bot drawn for the team: its Coordinator, else its first member. */
  faceId: string | null;
  members: { id: string }[];
  waiting: number;
}

/**
 * The teams of the device's projects, in the saved project order. What a team waits on is the sum
 * over its Coordinator and its members of what the Needs you screen counts for each of them, so
 * the two always agree.
 */
export function teamRows(
  data: DotsData,
  waiting: ReadonlyMap<string, number>,
  untitled: string,
): TeamRow[] {
  return (data.projects ?? []).map((project) => {
    const coordinatorId = projectCoordinatorId(project.id);
    const ids = new Set([coordinatorId, ...project.dotIds]);
    let count = 0;
    for (const id of ids) count += waiting.get(id) ?? 0;
    const lead = data.dots.find((dot) => dot.id === coordinatorId);
    const coordinator = lead?.name.trim() || null;
    const members = data.dots.filter((dot) => project.dotIds.includes(dot.id));
    return {
      projectId: project.id,
      name: project.name.trim() || untitled,
      coordinator,
      faceId: lead?.id ?? members[0]?.id ?? null,
      members,
      waiting: count,
    };
  });
}

function TeamChatRow({
  team,
  divided,
  open,
}: {
  team: TeamRow;
  divided: boolean;
  open(projectId: string): void;
}) {
  const { t } = useBotsStrings();
  const press = useCallback(() => open(team.projectId), [open, team.projectId]);
  const subtitle = team.coordinator
    ? t("Coordinator: {{name}}", { name: team.coordinator })
    : t("No Coordinator yet");
  const count = team.waiting > 99 ? "99+" : String(team.waiting);
  const waiting = useMemo(
    () => (team.waiting > 0 ? <Text style={hubStyles.reasonApproval}>{count}</Text> : null),
    [team.waiting, count],
  );
  return (
    <TeamRowButton
      faceId={team.faceId}
      members={team.members}
      membersTestID={`bots-next-home-team-members-${team.projectId}`}
      trailing={waiting}
      divided={divided}
      onPress={press}
      accessibilityLabel={
        team.waiting > 0
          ? t("Open team chat {{name}}, {{count}} waiting for you", {
              name: team.name,
              count: team.waiting,
            })
          : t("Open team chat {{name}}", { name: team.name })
      }
      testID={`bots-next-home-team-${team.projectId}`}
    >
      <Text style={rosterStyles.cardName} numberOfLines={2} ellipsizeMode="tail">
        {team.name}
      </Text>
      <Text style={hubStyles.facts} numberOfLines={1} ellipsizeMode="tail">
        {subtitle}
      </Text>
    </TeamRowButton>
  );
}

/** A card on Home for the teams (one per project): each opens the team chat. */
export function HomeTeamChats({
  data,
  hostId,
  loading = false,
  openTeam,
}: {
  data: DotsData;
  hostId: string | null;
  loading?: boolean;
  openTeam(projectId: string): void;
}) {
  const { t } = useBotsStrings();
  const waiting = useWaitingCounts(hostId, loading);
  const teams = useMemo(() => teamRows(data, waiting, t("Untitled project")), [data, waiting, t]);
  if (teams.length === 0) return null;
  return (
    <View style={hubStyles.section} testID="bots-next-home-teams">
      <View style={hubStyles.sectionHeader}>
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("Team chats")}
        </Text>
        <Text style={hubStyles.sectionCount}>{teams.length}</Text>
      </View>
      <View style={hubStyles.needsCard}>
        {teams.map((team, index) => (
          <TeamChatRow key={team.projectId} team={team} divided={index > 0} open={openTeam} />
        ))}
      </View>
    </View>
  );
}

/** How many things each Bot waits on the person for, from what the Needs you screen reads. */
export function useWaitingCounts(
  hostId: string | null,
  loading: boolean,
): ReadonlyMap<string, number> {
  const inbox = useLoad(queries.approvalInbox(), Boolean(hostId) && !loading);
  return useMemo(
    () =>
      new Map(
        (inbox.data ? inboxByBot(inbox.data) : []).map((group) => [
          group.botId,
          group.approvals.length + group.questions.length,
        ]),
      ),
    [inbox.data],
  );
}

export interface BotsHomeProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading?: boolean;
  /** Opens a Bot beside its chat. */
  showBot(botId: string): void;
  continueTo(botId: string, text: string): void;
  newBot(): void;
  /** Opens a team's chat. */
  openTeam?(projectId: string): void;
  /** Goes back to the chat that was open; absent when none was. */
  onClose?: () => void;
  /** The Needs you screen, at the request Home was opened for. */
  needsYou: ReactNode;
}

/** Home in the chat's place: the message box, Needs you with the Bots that wait, then teams. */
export function BotsHome({
  data,
  hostId,
  loading,
  showBot,
  continueTo,
  newBot,
  openTeam,
  onClose,
  needsYou,
}: BotsHomeProps) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.root} testID="bots-next-home">
      {onClose ? (
        <View style={styles.bar}>
          <Button size="sm" variant="ghost" leftIcon={BACK} onPress={onClose}>
            {t("Back to chat")}
          </Button>
        </View>
      ) : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.column}>
          <View style={styles.inset}>
            <HomeMessage data={data} continueTo={continueTo} newBot={newBot} />
          </View>
          <View style={hubStyles.section}>
            <View style={styles.inset}>
              <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
                {t("Needs you")}
              </Text>
              <WaitingBots data={data} hostId={hostId} loading={loading} showBot={showBot} />
            </View>
            <View testID="bots-next-needs-you">{needsYou}</View>
          </View>
          {openTeam ? (
            <View style={styles.inset}>
              <HomeTeamChats data={data} hostId={hostId} loading={loading} openTeam={openTeam} />
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  scroll: { flex: 1, minHeight: 0 },
  content: { paddingVertical: theme.spacing[6] },
  column: {
    width: "100%",
    maxWidth: HOME_MAX_WIDTH,
    alignSelf: "center",
    gap: theme.spacing[6],
  },
  inset: { gap: theme.spacing[2], paddingHorizontal: theme.spacing[4] },
  waiting: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
}));
