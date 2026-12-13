import { useMemo } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { botsColor } from "../tokens";
import { BotFace } from "./bot-face";
import { PressRow } from "./press-row";
import { Text } from "./text";

export interface ConversationRowBot {
  id: string;
  name: string;
  seed: string;
}

/**
 * A conversation in a list: the Bot it is with, the Bots' names, the conversation's name and the
 * last thing said in it. One with something new reads heavier, and no color.
 */
export function ConversationRow({
  name,
  bots,
  lastMessage,
  when,
  unread,
  selected,
  onPress,
  testID,
}: {
  name: string;
  bots: ConversationRowBot[];
  lastMessage?: string | null;
  when?: string;
  unread?: boolean;
  working?: boolean;
  /** The one open beside the list. */
  selected?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const lead = bots[0];
  const second = bots[1];
  const pressState = useMemo(() => ({ selected: Boolean(selected) }), [selected]);
  return (
    <PressRow
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={pressState}
      onPress={onPress}
      style={[styles.row, selected ? styles.selected : null]}
      testID={testID}
    >
      {second ? (
        <View style={styles.pair}>
          <View style={styles.pairFirst}>
            <BotFace seed={lead?.seed ?? ""} name={lead?.name ?? name} size={28} />
          </View>
          <View style={styles.pairSecond}>
            <BotFace seed={second.seed} name={second.name} size={26} />
          </View>
        </View>
      ) : (
        <BotFace seed={lead?.seed ?? ""} name={lead?.name ?? name} size={40} />
      )}
      <View style={styles.text}>
        <View style={styles.meta}>
          <Text variant="caption" tone="muted" numberOfLines={1} style={styles.names}>
            {bots.map((bot) => bot.name).join(", ")}
          </Text>
          {when ? (
            <Text variant="caption" tone="muted">
              {when}
            </Text>
          ) : null}
        </View>
        <Text variant={unread ? "label" : "body"} numberOfLines={1}>
          {name}
        </Text>
        {lastMessage ? (
          <Text tone="muted" numberOfLines={2}>
            {lastMessage}
          </Text>
        ) : null}
      </View>
    </PressRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  selected: { backgroundColor: botsColor(theme, "frame-selected") },
  pair: { width: 40, height: 40 },
  pairFirst: { position: "absolute", top: 0, left: 0 },
  pairSecond: {
    position: "absolute",
    right: 0,
    bottom: 0,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[2],
    borderColor: botsColor(theme, "background"),
  },
  text: { flex: 1, minWidth: 0, gap: theme.spacing[0.5] },
  meta: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  names: { flex: 1, minWidth: 0 },
}));
