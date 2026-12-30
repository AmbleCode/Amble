// The Bot panel in the new Bots layout (`DESIGN.md` §2): everything about one Bot, beside its chat
// on a wide window and in the chat's place otherwise. It is Amble's long Bot settings form, the one
// editor for a Bot (autosave, Done, Delete with its guards), drawn as a sidebar. What a Bot has
// outside the form (routines, activity, memory, skills) is a row of the section it belongs to.
import Activity from "lucide-react-native/icons/activity";
import Brain from "lucide-react-native/icons/brain";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import Sparkles from "lucide-react-native/icons/sparkles";
import { useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import { StatusBadge } from "@/components/ui/status-badge";
import { useWaitingRuleCount } from "../knowledge/corrections";
import { useBotCorrectionsPort } from "../knowledge/corrections-host";
import { useCorrectionsText } from "../knowledge/corrections-strings";
import {
  resolveBotsSettingsServerId,
  resolveDotComputerServerId,
} from "../computer/resolve-computer";
import { BotExtrasSection } from "../bot-extras/section";
import { DotSettings, type SpecialistSettingsGroup } from "../dot-home";
import { BotsImportSection } from "../hermes";
import { Icon, type KitIcon } from "../kit/components/icon";
import { botsColor } from "../kit/tokens";
import type { BotsCompanionView } from "../computer/companion-view";
import type { Dot, DotChat, DotsData } from "../model";
import { botPlaces, type UpkeepThing } from "./bot-panel-model";
import { useFrameBotSettings, type FrameSettingsHost } from "./bot-settings-ports";

type Place = "routines" | "activity" | "memory" | "skills";

const ICONS: Record<Place, KitIcon> = {
  routines: CalendarClock,
  activity: Activity,
  memory: Brain,
  skills: Sparkles,
};

/** A row of the sidebar that opens one of the Bot's places. */
function PlaceRow({
  place,
  label,
  hint,
  dotId,
  badge,
  showRoutines,
  showUpkeep,
}: {
  place: Place;
  label: string;
  hint?: string;
  dotId: string;
  badge?: ReactNode;
  showRoutines(botId: string): void;
  showUpkeep(place: UpkeepThing, botId: string): void;
}) {
  const press = useCallback(() => {
    if (place === "routines") showRoutines(dotId);
    else if (place === "activity") showUpkeep("bot-activity", dotId);
    else showUpkeep(place, dotId);
  }, [dotId, place, showRoutines, showUpkeep]);
  const leading = useMemo(
    () => <Icon icon={ICONS[place]} size={16} color="muted-foreground" />,
    [place],
  );
  return (
    <SettingsDetailRow
      label={label}
      hint={hint}
      leading={leading}
      labelAccessory={badge}
      onPress={press}
      testID={`bots-next-bot-place-${place}`}
    />
  );
}

/** The place rows for `dot`, by the section of the sidebar each sits in. */
function usePlaceRows(
  data: DotsData,
  dot: Dot,
  showRoutines: (botId: string) => void,
  showUpkeep: (place: UpkeepThing, botId: string) => void,
) {
  const { t } = useBotsStrings();
  const c = useCorrectionsText();
  // Only when something waits.
  const waiting = useWaitingRuleCount(dot.id, useBotCorrectionsPort(dot, data.chats));
  return useMemo(() => {
    const has = botPlaces({ dot, chats: data.chats });
    const row = (place: Place, label: string, hint?: string, badge?: ReactNode) => (
      <PlaceRow
        key={place}
        place={place}
        label={label}
        hint={hint}
        dotId={dot.id}
        badge={badge}
        showRoutines={showRoutines}
        showUpkeep={showUpkeep}
      />
    );
    const routines = [];
    if (has.routines)
      routines.push(
        row(
          "routines",
          t("Routines"),
          t("Schedules, check-ins, responsibilities and tracked pages"),
        ),
      );
    if (has.activity) routines.push(row("activity", t("Activity")));
    const knowledge = [];
    if (has.memory) knowledge.push(row("memory", t("Memory"), t("What this Bot remembers")));
    // Rules from corrections do not need learning on, so a waiting one brings the row.
    if (has.skills || waiting) {
      const badge = waiting ? (
        <StatusBadge label={String(waiting)} variant="warning" testID="bots-next-skills-waiting" />
      ) : undefined;
      knowledge.push(row("skills", t("Skills"), t("What this Bot knows how to do"), badge));
    }
    const note = waiting ? `${c("rulesTitle")}: ${waiting}` : undefined;
    return { routines, knowledge, waiting: note };
  }, [data.chats, dot, showRoutines, showUpkeep, t, waiting, c]);
}

export interface BotPanelProps {
  data: DotsData;
  dot: Dot;
  hosts: readonly FrameSettingsHost[];
  /** The chat shown beside the panel, if any. */
  shownDraftId: string | null;
  /** The part of the form asked for last, and a key that changes with every ask. */
  group?: SpecialistSettingsGroup;
  groupKey: number;
  close(): void;
  openChat(chat: DotChat): void;
  chatGone(dotId: string, draftId: string): void;
  /** Opens the routines place: every routine the Bots start by themselves, in one list. */
  showRoutines(botId: string): void;
  /** Opens the Memory or Skills place for a Bot. */
  showUpkeep(place: UpkeepThing, botId: string): void;
  /** Opens the Bot's one Skills sheet; without it the Skills row opens the shared place. */
  openSkills?(botId: string): void;
  notify(message: string): void;
  /** On a phone the chats list in the form is drawn for a narrow screen. */
  compact: boolean;
  /** Something the frame shows above the form, such as Back to the chat. */
  top?: ReactNode;
  /** Opens one companion view beside the Bot chat instead of navigating to the workspace. */
  openCompanion?(view: BotsCompanionView): void;
}

export function BotPanel({
  data,
  dot,
  hosts,
  shownDraftId,
  group,
  groupKey,
  close,
  openChat,
  chatGone,
  showRoutines,
  showUpkeep,
  openSkills,
  notify,
  compact,
  top,
  openCompanion,
}: BotPanelProps) {
  const { actions, tools } = useFrameBotSettings({
    data,
    dot,
    hosts,
    shownDraftId,
    active: true,
    compact,
    notify,
    openChat,
    chatGone,
    showUpkeep,
    showRoutines,
    openCompanion,
  });
  const showPlace = useCallback(
    (place: UpkeepThing, botId: string) => {
      if (place === "skills" && openSkills) openSkills(botId);
      else showUpkeep(place, botId);
    },
    [openSkills, showUpkeep],
  );
  const places = usePlaceRows(data, dot, showRoutines, showPlace);
  // Import sits last: it is upkeep of this one Bot's work, and show only for
  // the Owner on a computer that offers them.
  const upkeepServerId =
    resolveDotComputerServerId(dot, data.chats, data.runsOn) ??
    resolveBotsSettingsServerId(data, actions.profileHostId, actions.hosts);
  const trail = useMemo(
    () => (
      <>
        <BotExtrasSection data={data} dot={dot} />
        {upkeepServerId ? <BotsImportSection serverId={upkeepServerId} /> : null}
      </>
    ),
    [data, dot, upkeepServerId],
  );
  return (
    <View style={styles.root} testID="bots-next-bot-panel">
      {top}
      <View style={styles.fill}>
        <DotSettings
          key={dot.id}
          dot={dot}
          data={data}
          actions={actions}
          close={close}
          initialGroup={group}
          initialGroupKey={groupKey}
          tools={tools}
          placement="bar"
          places={places}
          trail={trail}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
}));
