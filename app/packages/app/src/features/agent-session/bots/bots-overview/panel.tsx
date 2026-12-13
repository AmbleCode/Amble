import { useCallback, useMemo, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { Plus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { controlIconSize } from "@/components/ui/control-geometry";
import type { Theme } from "@/styles/theme";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { DotsData } from "../model";
import { orderRosterBots } from "../settings/model";
import { useBotsRosterPreferences } from "../settings/roster-preferences";
import { useMascotStates } from "../mascot-status";
import { standaloneBots } from "../project-board/model";
import { useChordsStyles } from "../styles";
import type { ProjectHeadingActions } from "../project-headings/heading-row";
import { buildHub } from "./hub-model";
import { hubStyles } from "./hub-styles";
import { PetsRoster } from "./pets-roster";
import { latestChatsByDot } from "./roster-model";
import { rosterStyles } from "./roster-styles";
import { TeamChats } from "./team-chats";
import { teamChats } from "./team-chats-model";
import { useBotRowFacts } from "./use-row-facts";
import { NeedsYou } from "./needs-you";
import { HomeStart } from "./home-start";
import {
  BOTS_BOARD_MIN_WIDTH,
  BotsNavigationFooter,
  type BotsNavigationTools,
} from "../navigation";

const ThemedPlus = withUnistyles(Plus);
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const newBotIcon = <ThemedPlus size={controlIconSize.sm} uniProps={foregroundMapping} />;

export interface BotsOverviewProps {
  data: DotsData;
  selectDot(id: string): void;
  editDot(id: string): void;
  viewWorkspace?(id: string): void;
  /** Adds the bot to a project or removes it. Grouping never changes the bot's Space access. */
  assignProject?(dotId: string, projectId: string, assigned: boolean): void;
  newDot(): void;
  /** The selected Bot, if any: it starts as the hero and is marked current. Never written here. */
  selectedDotId?: string | null;
  /** Opens a project's room, its team chat. */
  openProject?(id: string): void;
  /** Moves a project's heading; the saved project order is the heading order. */
  moveProject?: ProjectHeadingActions["move"];
  /** Opens a project's settings, where it is renamed or removed. */
  editProject?(id: string): void;
  /**
   * Scheduled & activity, Memories & research and Bots settings, drawn as labelled rows at the bottom
   * whenever the side list that also carries them is hidden.
   */
  tools?: BotsNavigationTools;
}

function hubSubtitle(t: TFunction, needs: number, working: number): string {
  if (needs > 0) return t("{{count}} waiting on you", { count: needs });
  if (working > 0) return t("{{count}} working, nothing needs you", { count: working });
  return t("Nothing needs you right now");
}

/** The roster with no Bot to show. */
function NoBots({ ownOnly }: { ownOnly: boolean }) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  if (ownOnly) {
    return (
      <View style={hubStyles.section} testID="bot-roster-empty">
        <Text accessibilityRole="header" style={hubStyles.sectionTitle}>
          {t("botsPets.roster.yourBots", { defaultValue: "Your Bots" })}
        </Text>
        <View style={hubStyles.clear}>
          <Text style={styles.muted}>
            {t("botsHome.noIndividual", { defaultValue: "No individual Bots yet" })}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View style={rosterStyles.empty} testID="bot-roster-empty">
      <View style={rosterStyles.emptyPet} accessibilityElementsHidden />
      <Text style={[styles.text, rosterStyles.centered]}>{t("Your bots will appear here.")}</Text>
      <Text style={[styles.muted, rosterStyles.centered]}>
        {t("Create a bot, name it, and choose the context it can use.")}
      </Text>
    </View>
  );
}

/**
 * The Bots home, one column at every width. On a wide window it is centred: the message box, what
 * needs the person (answered in place where the host allows), team chats, then every Bot as an equal
 * pet card, with counts in the section headings. A phone lists the Bots before the team chats and
 * sums up the counts under the title. The tool icons close either one when the side list is hidden.
 * Grouping comes from each bot's own agent status, so it never claims work the agent has not reported.
 */
export function BotsOverview({
  data,
  selectDot,
  editDot,
  viewWorkspace,
  assignProject,
  newDot,
  selectedDotId,
  openProject,
  moveProject,
  editProject,
  tools,
}: BotsOverviewProps) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { width } = useWindowDimensions();
  const boardHidden = width < BOTS_BOARD_MIN_WIDTH;
  const states = useMascotStates();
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
  const atLimit = data.dots.length >= 64;
  const latestChats = useMemo(() => latestChatsByDot(data.chats), [data.chats]);
  const preferences = useBotsRosterPreferences();
  const [showHidden, setShowHidden] = useState(false);
  const bots = useMemo(() => {
    const standalone = standaloneBots(data);
    const listed = showHidden
      ? standalone
      : standalone.filter((dot) => !preferences.hidden[dot.id]);
    return orderRosterBots(listed, preferences.pinned);
  }, [data, preferences.hidden, preferences.pinned, showHidden]);
  const hiddenCount = useMemo(
    () => standaloneBots(data).filter((dot) => preferences.hidden[dot.id]).length,
    [data, preferences.hidden],
  );
  const rosterData = useMemo<DotsData>(
    () =>
      showHidden ? data : { ...data, dots: data.dots.filter((dot) => !preferences.hidden[dot.id]) },
    [data, preferences.hidden, showHidden],
  );
  const toggleHidden = useCallback(() => setShowHidden((shown) => !shown), []);
  const hiddenState = useMemo(() => ({ expanded: showHidden }), [showHidden]);
  const hub = useMemo(
    () => buildHub(bots, states, data.tasks, latestChats),
    [bots, states, data.tasks, latestChats],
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
  const [scheduleError, setScheduleError] = useState<string | null>(null);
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
  const columnStyle = [styles.botsOverview, hubStyles.column, !compact && hubStyles.wideColumn];
  // With team chats listed above on a wide window, only the Bots of their own are missing.
  let roster = <NoBots ownOnly={!compact && teams.length > 0 && !hiddenCount} />;
  if (bots.length) {
    roster = (
      <PetsRoster
        data={rosterData}
        hub={hub}
        facts={facts}
        selectedDotId={selectedDotId}
        selectDot={selectDot}
        editDot={editDot}
        viewWorkspace={viewWorkspace}
        assignProject={assignProject}
        toggleSchedule={toggleSchedule}
        headingActions={headingActions}
      />
    );
  }
  return (
    <View style={columnStyle} testID="bots-overview">
      <View style={styles.between}>
        <View style={hubStyles.headerText}>
          <Text accessibilityRole="header" style={styles.overviewTitle}>
            {t("Bots")}
          </Text>
          {compact && bots.length > 0 && (
            <Text style={hubStyles.subtitle} testID="bot-hub-subtitle">
              {hubSubtitle(t, needs, working)}
            </Text>
          )}
        </View>
        <Button
          size={compact ? "md" : "sm"}
          shape={compact ? undefined : "round"}
          style={compact ? hubStyles.touch : undefined}
          leftIcon={newBotIcon}
          onPress={newDot}
          disabled={atLimit}
        >
          {t("bots.newBot", { defaultValue: "New bot" })}
        </Button>
      </View>
      {atLimit && (
        <Text style={styles.muted}>
          {t("Bot limit reached. Delete a bot before adding another.")}
        </Text>
      )}
      {scheduleError ? (
        <Text accessibilityRole="alert" style={hubStyles.factsWarning}>
          {scheduleError}
        </Text>
      ) : null}
      <HomeStart groups={botGroups} onNewBot={newDot} />
      <NeedsYou
        needs={hub.needs}
        teams={teams}
        chats={data.chats}
        hasBots={bots.length > 0 || teams.length > 0}
        selectDot={selectDot}
        openProject={openProject}
      />
      {compact ? roster : null}
      {openProject && <TeamChats teams={teams} open={openProject} />}
      {compact ? null : roster}
      {hiddenCount ? (
        <PressHighlight
          accessibilityRole="button"
          accessibilityState={hiddenState}
          onPress={toggleHidden}
          style={rosterStyles.hiddenRow}
          testID="bot-roster-hidden"
        >
          <Text style={styles.muted}>
            {showHidden ? t("Hide hidden bots") : t("Hidden ({{count}})", { count: hiddenCount })}
          </Text>
        </PressHighlight>
      ) : null}
      {boardHidden && tools && <BotsNavigationFooter tools={tools} />}
    </View>
  );
}
