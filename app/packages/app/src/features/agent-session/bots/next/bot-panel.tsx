// The Bot panel in the new Bots layout (`DESIGN.md` §2): everything about one Bot, beside its chat
// on a wide window and in the chat's place otherwise. It is Amble's long Bot settings form, the one
// editor for a Bot (autosave, Done, Delete with its guards), drawn as a sidebar. What a Bot has
// outside the form (routines, activity, memory, skills, apps) is a row of the section it belongs to.
import { Activity, Brain, CalendarClock, Plug, Sparkles } from "lucide-react-native";
import { useCallback, useMemo, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsDetailRow } from "@/components/settings";
import {
  resolveBotsSettingsServerId,
  resolveDotComputerServerId,
} from "../computer/resolve-computer";
import { DotSettings, type SpecialistSettingsGroup } from "../dot-home";
import { BotsCheckpointsSection, BotsImportSection } from "../hermes";
import { checkpointBotsOf } from "../hermes/checkpoint-bots";
import { Icon, type KitIcon } from "../kit/components/icon";
import { botsColor } from "../kit/tokens";
import { chatToOpen } from "../bot-dock/data";
import type { Dot, DotChat, DotsData } from "../model";
import { botPlaces, type UpkeepThing } from "./bot-panel-model";
import { BotCallButton } from "./call-button";
import { useFrameBotSettings, type FrameSettingsHost } from "./bot-settings-ports";

type Place = "routines" | "activity" | "memory" | "skills" | "apps";

const ICONS: Record<Place, KitIcon> = {
  routines: CalendarClock,
  activity: Activity,
  memory: Brain,
  skills: Sparkles,
  apps: Plug,
};

/** A row of the sidebar that opens one of the Bot's places. */
function PlaceRow({
  place,
  label,
  hint,
  dotId,
  showRoutines,
  showUpkeep,
}: {
  place: Place;
  label: string;
  hint?: string;
  dotId: string;
  showRoutines(botId: string): void;
  showUpkeep(place: UpkeepThing, botId: string): void;
}) {
  const press = useCallback(() => {
    if (place === "routines") showRoutines(dotId);
    else if (place === "activity") showUpkeep("bot-activity", dotId);
    else showUpkeep(place === "apps" ? "plugins" : place, dotId);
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
  return useMemo(() => {
    const has = botPlaces({ dot, chats: data.chats });
    const row = (place: Place, label: string, hint?: string) => (
      <PlaceRow
        key={place}
        place={place}
        label={label}
        hint={hint}
        dotId={dot.id}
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
    if (has.skills) knowledge.push(row("skills", t("Skills"), t("What this Bot knows how to do")));
    knowledge.push(
      row(
        "apps",
        t("Apps"),
        dot.policy?.connectedApps === true ? t("Connected apps on") : t("Connected apps off"),
      ),
    );
    return { routines, knowledge };
  }, [data.chats, dot, showRoutines, showUpkeep, t]);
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
  openInCurrent(botId?: string): void;
  /** Opens the routines place: every routine the Bots start by themselves, in one list. */
  showRoutines(botId: string): void;
  /** Opens the Memory or Skills place for a Bot. */
  showUpkeep(place: UpkeepThing, botId: string): void;
  notify(message: string): void;
  /** On a phone the chats list in the form is drawn for a narrow screen. */
  compact: boolean;
  /** Something the frame shows above the form, such as Back to the chat. */
  top?: ReactNode;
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
  openInCurrent,
  showRoutines,
  showUpkeep,
  notify,
  compact,
  top,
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
    openInCurrent,
    showRoutines,
  });
  const places = usePlaceRows(data, dot, showRoutines, showUpkeep);
  const { t } = useBotsStrings();
  // Calling from here reaches the chat shown beside the panel, or else the Bot's newest one.
  const callChat = useMemo(() => {
    const started = data.chats.filter(
      (chat) => chat.dotId === dot.id && chat.agentId && chat.serverId,
    );
    return (
      started.find((chat) => chat.draftId === shownDraftId) ?? chatToOpen(started, dot.id, null)
    );
  }, [data.chats, dot.id, shownDraftId]);
  // Checkpoints and import sit last: they are upkeep of this one Bot's work, and show only for
  // the Owner on a computer that offers them.
  const upkeepServerId =
    resolveDotComputerServerId(dot, data.chats, data.runsOn) ??
    resolveBotsSettingsServerId(data, actions.profileHostId, actions.hosts);
  const checkpointBots = useMemo(
    () =>
      checkpointBotsOf(
        { chats: data.chats.filter((chat) => chat.dotId === dot.id), dots: data.dots },
        upkeepServerId,
      ),
    [data.chats, data.dots, dot.id, upkeepServerId],
  );
  const trail = useMemo(
    () =>
      upkeepServerId ? (
        <>
          <BotsCheckpointsSection serverId={upkeepServerId} bots={checkpointBots} />
          <BotsImportSection serverId={upkeepServerId} />
        </>
      ) : null,
    [checkpointBots, upkeepServerId],
  );
  return (
    <View style={styles.root} testID="bots-next-bot-panel">
      {top}
      <View style={styles.call}>
        <BotCallButton
          dot={dot}
          serverId={callChat?.serverId ?? ""}
          agentId={callChat?.agentId ?? null}
          label={t("Call {{name}}", { name: dot.name.trim() || t("Specialist") })}
          variant="outline"
          testID="bots-next-bot-panel-call"
        />
      </View>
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
  call: { alignItems: "center", paddingVertical: theme.spacing[2] },
}));
