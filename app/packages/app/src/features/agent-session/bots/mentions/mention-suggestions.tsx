import { memo, useCallback } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useBotsStrings } from "../kit/strings";
import { PressHighlight } from "@/components/ui/press-highlight";
import { DotMascot } from "../mascot";
import type { MentionBot } from "./parse";

const Suggestion = memo(function Suggestion({
  bot,
  pick,
}: {
  bot: MentionBot;
  pick(bot: MentionBot): void;
}) {
  const { t } = useBotsStrings();
  const press = useCallback(() => pick(bot), [pick, bot]);
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={t("Mention {{name}}", { name: bot.name.trim() })}
      onPress={press}
      style={styles.row}
      testID={`bot-mention-option-${bot.id}`}
    >
      <DotMascot identity={bot.id} small still />
      <Text style={styles.name} numberOfLines={1}>
        {bot.name.trim()}
      </Text>
    </PressHighlight>
  );
});

/**
 * Bots to address after typing a leading `@`. Each option is a focusable button, so Tab reaches
 * the list from the composer; choosing one fills `@Name ` and returns to typing.
 */
export function MentionSuggestions({
  bots,
  pick,
}: {
  bots: readonly MentionBot[];
  pick(bot: MentionBot): void;
}) {
  const { t } = useBotsStrings();
  if (!bots.length) return null;
  return (
    <View
      accessibilityRole="list"
      accessibilityLabel={t("Bots you can mention")}
      style={styles.list}
      testID="bot-mention-suggestions"
    >
      {bots.map((bot) => (
        <Suggestion key={bot.id} bot={bot} pick={pick} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  list: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
    padding: theme.spacing[0.5],
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 40,
    paddingHorizontal: theme.spacing[1.5],
    borderRadius: theme.borderRadius.md,
  },
  name: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
