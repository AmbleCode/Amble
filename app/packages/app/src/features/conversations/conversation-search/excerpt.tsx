import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { HistoryContentMatch } from "./results";

/** The saved message a History search matched. Plain text: it is not read as Markdown or links. */
export function ConversationSearchExcerpt({
  match,
  testID,
}: {
  match: HistoryContentMatch;
  testID: string;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.excerpt} testID={testID}>
      <Text style={styles.source}>
        {t(match.source === "user" ? "sessions.matchUser" : "sessions.matchAssistant")}
      </Text>
      <Text style={styles.snippet} numberOfLines={2}>
        {match.snippet}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  excerpt: { minWidth: 0, marginTop: theme.spacing[1], gap: theme.spacing[1] },
  source: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    fontWeight: theme.fontWeight.medium,
  },
  snippet: { fontSize: theme.fontSize.base, color: theme.colors.foreground, flexShrink: 1 },
}));
