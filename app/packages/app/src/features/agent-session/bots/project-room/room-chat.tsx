import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { RoomTranscriptEntry } from "@getpaseo/protocol/bot-room-transcript";
import { DotMascot } from "../mascot";
import { entryTimeOf } from "./room-entry";
import { tx } from "./transcript-access";

const AVATAR_SIZE = 28;
/** Name colours: a Bot keeps the same one in every room, picked from its id. */
const NAME_COLORS = ["#8b6cf0", "#4c9be8", "#d0577d", "#3fae7a", "#d19a3f", "#5bb5c9"];

export function nameColorFor(botId: string): string {
  let hash = 0;
  for (let index = 0; index < botId.length; index += 1) {
    hash = (hash * 31 + botId.charCodeAt(index)) >>> 0;
  }
  return NAME_COLORS[hash % NAME_COLORS.length]!;
}

export type RoomChatItem =
  | { kind: "owner"; key: string; entries: RoomTranscriptEntry[] }
  | { kind: "bot"; key: string; botId: string; botName: string; entries: RoomTranscriptEntry[] }
  | { kind: "notice"; key: string; entry: RoomTranscriptEntry };

/**
 * Folds chronological entries into chat runs: consecutive messages from the Owner, or from the
 * same Bot, share one name and one avatar. A notice always stands alone. Entries are never
 * reordered or merged across senders.
 */
export function groupRoomEntries(entries: readonly RoomTranscriptEntry[]): RoomChatItem[] {
  const items: RoomChatItem[] = [];
  for (const entry of entries) {
    if (entry.kind === "notice") {
      items.push({ kind: "notice", key: entry.id, entry });
      continue;
    }
    const last = items[items.length - 1];
    if (entry.kind === "owner") {
      if (last?.kind === "owner") last.entries.push(entry);
      else items.push({ kind: "owner", key: entry.id, entries: [entry] });
      continue;
    }
    if (last?.kind === "bot" && last.botId === entry.botId) last.entries.push(entry);
    else {
      items.push({
        kind: "bot",
        key: entry.id,
        botId: entry.botId,
        botName: entry.botName,
        entries: [entry],
      });
    }
  }
  return items;
}

function Bubble({ entry, owner }: { entry: RoomTranscriptEntry; owner?: boolean }) {
  const { t } = useTranslation();
  const bot = entry.botName.trim() || tx(t, "unknownBot");
  const to = entry.toBotName?.trim() || tx(t, "unknownBot");
  return (
    <View
      style={[styles.bubble, owner ? styles.ownerBubble : styles.botBubble]}
      testID={`bot-room-entry-${entry.id}`}
    >
      {entry.kind === "handoff" ? (
        <Text style={styles.handoff}>{tx(t, "handoff", { from: bot, to })}</Text>
      ) : null}
      <Text selectable style={styles.body}>
        {entry.text}
      </Text>
      {entry.truncated ? <Text style={styles.hint}>{tx(t, "shortened", { bot })}</Text> : null}
    </View>
  );
}

function BotRun({ item }: { item: Extract<RoomChatItem, { kind: "bot" }> }) {
  const { t } = useTranslation();
  const name = item.botName.trim() || tx(t, "unknownBot");
  const first = item.entries[0]!;
  const at = entryTimeOf(item.entries[item.entries.length - 1]!.at);
  return (
    <View style={styles.run} testID={`bot-room-run-${item.key}`}>
      <View style={styles.nameRow}>
        <Text style={[styles.botName, { color: nameColorFor(item.botId) }]} numberOfLines={1}>
          {name}
        </Text>
        {at ? <Text style={styles.time}>{at}</Text> : null}
      </View>
      <View style={styles.botRow}>
        <View style={styles.avatar} testID={`bot-room-avatar-${first.id}`}>
          <DotMascot identity={item.botId} small still />
        </View>
        <View style={styles.bubbles}>
          {item.entries.map((entry) => (
            <Bubble key={entry.id} entry={entry} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** The room as a chat: the Owner on the right, each Bot named with its icon on the left. */
export function RoomChat({ entries }: { entries: readonly RoomTranscriptEntry[] }) {
  const { t } = useTranslation();
  const items = groupRoomEntries(entries);
  return (
    <View style={styles.list} accessibilityRole="list" testID="bot-shared-chat">
      {items.map((item) => {
        if (item.kind === "owner") {
          return (
            <View key={item.key} style={styles.ownerRun} testID="bot-shared-you">
              {item.entries.map((entry) => (
                <Bubble key={entry.id} entry={entry} owner />
              ))}
            </View>
          );
        }
        if (item.kind === "notice") {
          const bot = item.entry.botName.trim() || tx(t, "unknownBot");
          return (
            <View key={item.key} style={styles.noticeRow} testID={`bot-room-entry-${item.key}`}>
              <View style={styles.noticeBubble}>
                <Text style={styles.noticeTitle}>{tx(t, "notice", { bot })}</Text>
                <Text selectable style={styles.body}>
                  {item.entry.text}
                </Text>
              </View>
            </View>
          );
        }
        return <BotRun key={item.key} item={item} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: { gap: theme.spacing[3] },
  run: { gap: theme.spacing[1], minWidth: 0 },
  nameRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: theme.spacing[2],
    paddingLeft: AVATAR_SIZE + theme.spacing[2],
  },
  botName: { fontSize: theme.fontSize.sm, fontWeight: theme.fontWeight.medium, flexShrink: 1 },
  time: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 0 },
  botRow: { flexDirection: "row", alignItems: "flex-end", gap: theme.spacing[2], minWidth: 0 },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  bubbles: { flexShrink: 1, gap: theme.spacing[1], alignItems: "flex-start", minWidth: 0 },
  ownerRun: { alignItems: "flex-end", gap: theme.spacing[1], minWidth: 0 },
  bubble: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    maxWidth: "85%",
    minWidth: 0,
  },
  botBubble: { backgroundColor: theme.colors.surface2 },
  ownerBubble: { backgroundColor: theme.colors.surface3 },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  handoff: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  noticeRow: { alignItems: "center" },
  noticeBubble: {
    gap: theme.spacing[1],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.statusWarning,
    maxWidth: "85%",
  },
  noticeTitle: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
