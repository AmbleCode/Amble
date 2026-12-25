import ArrowRight from "lucide-react-native/icons/arrow-right";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { RoomTranscriptEntry } from "@getpaseo/protocol/bot-room-transcript";
import { tx } from "./transcript-access";

const HandoffIcon = withUnistyles(ArrowRight, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
}));

export function entryTimeOf(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function EntryHeader({ title, at, icon }: { title: string; at: string; icon?: boolean }) {
  return (
    <View style={styles.cardHeader}>
      <View style={styles.titleGroup}>
        {icon ? <HandoffIcon /> : null}
        <Text style={styles.name} numberOfLines={2}>
          {title}
        </Text>
      </View>
      {at ? <Text style={styles.time}>{at}</Text> : null}
    </View>
  );
}

/** One attributed room entry: a Bot's reply, the Owner's message, a hand-off or a notice. */
export function RoomEntryCard({
  entry,
  ownerLabel,
}: {
  entry: RoomTranscriptEntry;
  ownerLabel?: string;
}) {
  const { t } = useTranslation();
  const bot = entry.botName.trim() || tx(t, "unknownBot");
  const at = entryTimeOf(entry.at);
  const shortened = entry.truncated ? (
    <Text style={styles.hint}>{tx(t, "shortened", { bot })}</Text>
  ) : null;
  if (entry.kind === "handoff") {
    const to = entry.toBotName?.trim() || tx(t, "unknownBot");
    return (
      <View style={styles.card} testID={`bot-room-entry-${entry.id}`}>
        <EntryHeader title={tx(t, "handoff", { from: bot, to })} at={at} icon />
        <Text selectable style={styles.quote}>
          {entry.text}
        </Text>
        {shortened}
      </View>
    );
  }
  if (entry.kind === "notice") {
    return (
      <View style={[styles.card, styles.noticeCard]} testID={`bot-room-entry-${entry.id}`}>
        <EntryHeader title={tx(t, "notice", { bot })} at={at} />
        <Text selectable style={styles.body}>
          {entry.text}
        </Text>
      </View>
    );
  }
  const owner = entry.kind === "owner";
  return (
    <View style={[styles.card, owner && styles.ownerCard]} testID={`bot-room-entry-${entry.id}`}>
      <EntryHeader title={owner ? (ownerLabel ?? tx(t, "youTo", { bot })) : bot} at={at} />
      <Text selectable style={styles.body}>
        {entry.text}
      </Text>
      {shortened}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    minWidth: 0,
  },
  ownerCard: { backgroundColor: theme.colors.surface2 },
  noticeCard: { borderColor: theme.colors.statusWarning },
  cardHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  titleGroup: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1], flexShrink: 1 },
  name: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  time: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 0 },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.base, flexShrink: 1 },
  quote: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    paddingLeft: theme.spacing[3],
    borderLeftWidth: 2,
    borderLeftColor: theme.colors.border,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
