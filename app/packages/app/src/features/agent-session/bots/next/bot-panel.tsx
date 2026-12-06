// The Bot panel in the new Bots layout (`DESIGN.md` §2): everything about one Bot, beside its chat
// on a wide window and in the chat's place otherwise. It is Amble's long Bot settings form, the one
// editor for a Bot (autosave, Done, Delete with its guards), led by the eight things a Bot has in
// their fixed order. Each of those opens its part of the form, or the current layout for the parts
// not in the new layout yet.
import {
  Activity,
  Brain,
  CalendarClock,
  MessagesSquare,
  Monitor,
  Plug,
  ShieldCheck,
  Sparkles,
} from "lucide-react-native";
import { useCallback, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  resolveBotsSettingsServerId,
  resolveDotComputerServerId,
} from "../computer/resolve-computer";
import { DotSettings, type SpecialistSettingsGroup } from "../dot-home";
import { BotsCheckpointsSection, BotsImportSection } from "../hermes";
import { checkpointBotsOf } from "../hermes/checkpoint-bots";
import type { KitIcon } from "../kit/components/icon";
import { Row, Rows } from "../kit/components/rows";
import { botsColor } from "../kit/tokens";
import type { Dot, DotChat, DotsData } from "../model";
import { botPanelRows, type BotThing, type BotThingRow, type UpkeepThing } from "./bot-panel-model";
import { useFrameBotSettings, type FrameSettingsHost } from "./bot-settings-ports";

const ICONS: Record<BotThing, KitIcon> = {
  conversations: MessagesSquare,
  routines: CalendarClock,
  memory: Brain,
  skills: Sparkles,
  apps: Plug,
  computer: Monitor,
  approvals: ShieldCheck,
  activity: Activity,
};

function titleOf(t: TFunction, thing: BotThing): string {
  switch (thing) {
    case "conversations":
      return t("Conversations");
    case "routines":
      return t("Routines");
    case "memory":
      return t("Memory");
    case "skills":
      return t("Skills");
    case "apps":
      return t("Apps");
    case "computer":
      return t("Computer");
    case "approvals":
      return t("Approvals");
    case "activity":
      return t("Activity");
  }
}

function summaryOf(t: TFunction, row: BotThingRow, computer: string): string {
  if (row.target.kind === "current") return t("Opens in the current layout");
  switch (row.thing) {
    case "conversations":
      return row.chats === 1 ? t("1 chat") : t("{{count}} chats", { count: row.chats ?? 0 });
    case "routines":
      return t("Schedules, check-ins, responsibilities and tracked pages");
    case "memory":
      return t("What this Bot remembers");
    case "skills":
      return t("What this Bot knows how to do");
    case "apps":
      return row.on ? t("Connected apps on") : t("Connected apps off");
    case "computer":
      return computer;
    case "approvals":
      return t("Computer rules and auto-review");
    default:
      return "";
  }
}

/** One of the things: its part of the form, or the current layout where it lives for now. */
function BotThingItem({
  row,
  dotId,
  computer,
  reveal,
  openInCurrent,
  showRoutines,
  showUpkeep,
}: {
  row: BotThingRow;
  dotId: string;
  computer: string;
  reveal(group: SpecialistSettingsGroup): void;
  openInCurrent(botId?: string): void;
  showRoutines(botId: string): void;
  showUpkeep(place: UpkeepThing, botId: string): void;
}) {
  const { t } = useTranslation();
  const { target } = row;
  const press = useCallback(() => {
    if (target.kind === "group") reveal(target.group);
    else if (target.kind === "routines") showRoutines(dotId);
    else if (target.kind === "upkeep") showUpkeep(target.place, dotId);
    else openInCurrent(dotId);
  }, [dotId, openInCurrent, reveal, showRoutines, showUpkeep, target]);
  return (
    <Row
      icon={ICONS[row.thing]}
      title={titleOf(t, row.thing)}
      description={summaryOf(t, row, computer)}
      onPress={press}
      testID={`bots-next-bot-thing-${row.thing}`}
    />
  );
}

/** The eight things this Bot has, as far as there is something to set for each. */
function BotThings({
  data,
  dot,
  hosts,
  reveal,
  openInCurrent,
  showRoutines,
  showUpkeep,
}: {
  data: DotsData;
  dot: Dot;
  hosts: readonly FrameSettingsHost[];
  reveal(group: SpecialistSettingsGroup): void;
  openInCurrent(botId?: string): void;
  showRoutines(botId: string): void;
  showUpkeep(place: UpkeepThing, botId: string): void;
}) {
  const { t } = useTranslation();
  const rows = useMemo(() => botPanelRows({ dot, chats: data.chats }), [data.chats, dot]);
  const serverId = resolveDotComputerServerId(dot, data.chats, data.runsOn);
  const computer = serverId
    ? hosts.find((host) => host.serverId === serverId)?.label || t("Saved computer unavailable")
    : t("No computer selected");
  return (
    <Rows testID="bots-next-bot-things">
      {rows.map((row) => (
        <BotThingItem
          key={row.thing}
          row={row}
          dotId={dot.id}
          computer={computer}
          reveal={reveal}
          openInCurrent={openInCurrent}
          showRoutines={showRoutines}
          showUpkeep={showUpkeep}
        />
      ))}
    </Rows>
  );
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
  /** Opens a part of the form. */
  reveal(group: SpecialistSettingsGroup): void;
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
  reveal,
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
  const lead = useMemo(
    () => (
      <BotThings
        data={data}
        dot={dot}
        hosts={hosts}
        reveal={reveal}
        openInCurrent={openInCurrent}
        showRoutines={showRoutines}
        showUpkeep={showUpkeep}
      />
    ),
    [data, dot, hosts, openInCurrent, reveal, showRoutines, showUpkeep],
  );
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
          lead={lead}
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
