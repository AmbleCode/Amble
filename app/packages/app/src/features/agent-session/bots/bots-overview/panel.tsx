import { useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import Plus from "lucide-react-native/icons/plus";
import { useBotsStrings, type BotsT } from "../kit/strings";
import { BotTileDetails } from "../kit/components/bot-tile";
import { Button } from "@/components/ui/button";
import { controlIconSize } from "@/components/ui/control-geometry";
import type { Theme } from "@/styles/theme";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData } from "../model";
import { orderRosterBots } from "../settings/model";
import { useMascotStates } from "../mascot-status";
import { standaloneBots } from "../project-board/model";
import { useChordsStyles } from "../styles";
import type { ProjectHeadingActions } from "../project-headings/heading-row";
import { buildHub } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { PetsRoster } from "./pets-roster";
import { inDeviceOrder } from "../next/bot-order";
import { latestChatsByDot } from "./roster-model";
import { useGroupPicker } from "./use-group-picker";
import { TeamChats } from "./team-chats";
import { teamChats } from "./team-chats-model";
import { useBotRowFacts } from "./use-row-facts";
import { NeedsYou, type PendingApprovals } from "./needs-you";
import { HomeStart } from "./home-start";
import { BotsNavigationFooter, type BotsNavigationTools } from "../navigation";
import { useBotsUnread } from "../use-bots-unread";
import { ReportsInbox } from "../reports-inbox";

const ThemedPlus = withUnistyles(Plus);
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const NOBODY: ReadonlySet<string> = new Set();
const newBotIcon = <ThemedPlus size={controlIconSize.sm} uniProps={foregroundMapping} />;

export interface BotsOverviewProps {
  data: DotsData;
  /** The computer whose reports inbox is shown; it may be offline, which the inbox says. */
  hostId?: string | null;
  selectDot(id: string): void;
  editDot(id: string): void;
  /** Adds the bot to a project or removes it. Grouping never changes the bot's Space access. */
  assignProject?(dotId: string, projectId: string, assigned: boolean): void;
  newDot(): void;
  /** Makes a project; drawn beside New group, where no Bots list offers it. */
  newProject?(): void;
  /** The selected Bot, if any: it starts as the hero and is marked current. Never written here. */
  selectedDotId?: string | null;
  /** Opens a project's room, its team chat. */
  openProject?(id: string): void;
  /** Moves a project's heading; the saved project order is the heading order. */
  moveProject?: ProjectHeadingActions["move"];
  /** Opens a project's settings, where it is renamed or removed. */
  editProject?(id: string): void;
  /** The Bots this device pins first and the ones it leaves out. */
  pinned?: ReadonlySet<string>;
  hidden?: ReadonlySet<string>;
  /**
   * False until the computer has said what its Bots are doing: the page then claims neither that
   * something waits nor that nothing does.
   */
  known?: boolean;
  /** Approvals and questions waiting on the Needs you screen, and how to get to it. */
  approvals?: PendingApprovals;
  /** Bot-to-Bot handoffs waiting on the Owner's recovery, when the computer offers it. */
  handoffs?: ReactNode;
  /**
   * Scheduled & activity, Memories & research and Bots settings, drawn at the bottom where no Bot
   * selector carries them.
   */
  tools?: BotsNavigationTools;
  /** Starts a group of these Bots and opens its team chat. */
  startGroup?(botIds: readonly string[]): void;
  /** Holding one Bot over another asked for a group of the two. */
  mergeBots?(source: string, target: string): void;
  /** A Bot was let go beside another, among the Bots the tiles show in `shown` order. */
  moveBot?(
    shown: readonly string[],
    source: string,
    target: string,
    place: "before" | "after",
  ): void;
  /** The Bots list stands beside this page, so it lists neither the Bots nor their groups. */
  listBeside?: boolean;
  /** What follows the team chats, such as the hidden Bots. */
  footer?: ReactNode;
}

function hubSubtitle(t: BotsT, needs: number, working: number): string {
  if (needs > 0) return t("{{count}} waiting on you", { count: needs });
  if (working > 0) return t("{{count}} working, nothing needs you", { count: working });
  return t("Nothing needs you right now");
}

/** Nothing where the Bots list stands beside the page and already shows what `section` would. */
function unlessBeside(listBeside: boolean | undefined, listed: boolean, section: ReactNode) {
  return listBeside && listed ? null : section;
}

/** "Bots", what waits, and New bot. */
function HubHeader({
  counted,
  waiting,
  working,
  atLimit,
  newDot,
  error,
}: {
  /** The computer has said what its Bots are doing, and there are Bots. */
  counted: boolean;
  waiting: number;
  working: number;
  atLimit: boolean;
  newDot(): void;
  error: string | null;
}) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  return (
    <>
      <View style={styles.between}>
        <View style={hubStyles.headerText}>
          <Text accessibilityRole="header" style={styles.overviewTitle}>
            {t("Bots")}
          </Text>
          {counted && (
            <Text style={hubStyles.subtitle} testID="bot-hub-subtitle">
              {hubSubtitle(t, waiting, working)}
            </Text>
          )}
        </View>
        <Button
          size={compact ? "md" : "sm"}
          style={compact ? hubStyles.touch : undefined}
          leftIcon={newBotIcon}
          onPress={newDot}
          disabled={atLimit}
        >
          {t("New bot")}
        </Button>
      </View>
      {atLimit && (
        <Text style={styles.muted}>
          {t("Bot limit reached. Delete a bot before adding another.")}
        </Text>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={hubStyles.factsWarning}>
          {error}
        </Text>
      ) : null}
    </>
  );
}

/**
 * The Bots home, one column at every width: every Bot as a picture tile, then the team chats, then
 * the message box. What needs the person goes above the tiles while there is something, and below
 * the team chats otherwise. Grouping comes from each bot's own agent status, so it never claims
 * work the agent has not reported.
 */
export function BotsOverview({
  data,
  hostId = null,
  selectDot,
  editDot,
  assignProject,
  newDot,
  newProject,
  selectedDotId,
  openProject,
  moveProject,
  editProject,
  pinned = NOBODY,
  hidden = NOBODY,
  known = true,
  approvals,
  handoffs,
  tools,
  footer,
  startGroup,
  mergeBots,
  moveBot,
  listBeside,
}: BotsOverviewProps) {
  const styles = useChordsStyles();
  const { t } = useBotsStrings();
  const states = useMascotStates();
  // The status the Bots list draws, so a card and its Bot's row cannot disagree.
  const detailOf = useContext(BotTileDetails);
  const statusOf = useMemo(
    () =>
      detailOf
        ? (botId: string) => {
            const detail = detailOf(botId);
            return detail && { bucket: detail.bucket ?? null, note: detail.status };
          }
        : undefined,
    [detailOf],
  );
  // The project each Bot belongs to, for the message box's Bot list.
  const botGroups = useMemo(() => {
    const groups = new Map<string, string>();
    for (const project of data.projects ?? []) {
      const name = project.name.trim();
      if (!name) continue;
      for (const id of project.dotIds) if (!groups.has(id)) groups.set(id, name);
    }
    return groups;
  }, [data.projects]);
  const latestChats = useMemo(() => latestChatsByDot(data.chats), [data.chats]);
  const bots = useMemo(() => {
    const listed = standaloneBots(data).filter((dot) => !hidden.has(dot.id));
    return orderRosterBots(
      inDeviceOrder(data, listed),
      Object.fromEntries([...pinned].map((id) => [id, true as const])),
    );
  }, [data, hidden, pinned]);
  const reorderBots = useMemo(
    () =>
      moveBot &&
      ((source: string, target: string, place: "before" | "after") =>
        moveBot(
          bots.map((bot) => bot.id),
          source,
          target,
          place,
        )),
    [bots, moveBot],
  );
  const rosterData = useMemo<DotsData>(
    () => ({ ...data, dots: data.dots.filter((dot) => !hidden.has(dot.id)) }),
    [data, hidden],
  );
  const hub = useMemo(
    () => buildHub(bots, states, data.tasks, latestChats, statusOf),
    [bots, states, data.tasks, latestChats, statusOf],
  );
  const teams = useMemo(
    () => (openProject ? teamChats(data, states, latestChats) : []),
    [openProject, data, states, latestChats],
  );
  const headingActions = useMemo(
    () =>
      openProject && moveProject && editProject
        ? { openTeamChat: openProject, move: moveProject, editProject }
        : undefined,
    [openProject, moveProject, editProject],
  );
  // A Coordinator waiting on the person counts too, so the summary never contradicts its card.
  const needs = hub.needs.length + teams.filter((team) => team.bucket === "needs").length;
  const working = hub.working.length + teams.filter((team) => team.bucket === "working").length;
  const { facts, setSchedulePaused } = useBotRowFacts(data);
  const { unreadBotIds, unreadRoomIds } = useBotsUnread(data);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const group = useGroupPicker(bots, startGroup);
  const urgent = needs > 0 || (approvals?.count ?? 0) > 0;
  const toggleSchedule = useCallback(
    (dotId: string, paused: boolean) => {
      const name = data.dots.find((entry) => entry.id === dotId)?.name.trim() || t("Unnamed bot");
      setScheduleError(null);
      void setSchedulePaused(dotId, paused).then((changed) => {
        if (!changed) {
          setScheduleError(t("Could not change {{name}}'s schedule. Nothing changed.", { name }));
        }
        return undefined;
      });
    },
    [data.dots, setSchedulePaused, t],
  );
  // With no Bots yet there is no roster, and the box that starts one heads the page.
  const start = <HomeStart groups={botGroups} onNewBot={newDot} />;
  const placed: { above?: ReactNode; roster?: ReactNode; below?: ReactNode } = bots.length
    ? {
        roster: (
          <PetsRoster
            data={rosterData}
            hub={hub}
            facts={facts}
            selectedDotId={selectedDotId}
            unreadBotIds={unreadBotIds}
            selectDot={selectDot}
            editDot={editDot}
            assignProject={assignProject}
            toggleSchedule={toggleSchedule}
            headingActions={headingActions}
            titled={urgent}
            startGroupWith={group.startWith}
            mergeBots={mergeBots}
            reorderBots={reorderBots}
          />
        ),
        below: start,
      }
    : { above: start };
  const needsYou = (
    <NeedsYou
      needs={hub.needs}
      teams={teams}
      chats={data.chats}
      hasBots={bots.length > 0 || teams.length > 0}
      known={known}
      approvals={approvals}
      selectDot={selectDot}
      openProject={openProject}
    />
  );
  return (
    <View style={[styles.botsOverview, hubStyles.column]} testID="bots-overview">
      <HubHeader
        counted={known && bots.length > 0}
        waiting={needs || (approvals?.count ?? 0)}
        working={working}
        atLimit={data.dots.length >= 64}
        newDot={newDot}
        error={scheduleError}
      />
      {urgent ? needsYou : null}
      {handoffs}
      {placed.above}
      {unlessBeside(listBeside, bots.length > 0, placed.roster)}
      {unlessBeside(
        listBeside,
        true,
        openProject && (
          <TeamChats
            teams={teams}
            open={openProject}
            editProject={editProject}
            newGroup={group.start}
            newProject={newProject}
            draggable={Boolean(group.start && mergeBots)}
            unreadRoomIds={unreadRoomIds}
          />
        ),
      )}
      {placed.below}
      {urgent ? null : needsYou}
      {group.sheet}
      <ReportsInbox key={hostId} hostId={hostId} />
      {footer}
      {tools && <BotsNavigationFooter tools={tools} />}
    </View>
  );
}
