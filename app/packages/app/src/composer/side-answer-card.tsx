import { useCallback, type ReactElement } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import type { SideAnswer } from "./side-question";

/** The reply to a `/btw` question. Dismissing it discards it; it was never saved to the chat. */
export function SideAnswerCard({
  value,
  onDismiss,
}: {
  value: SideAnswer;
  onDismiss: () => void;
}): ReactElement {
  const handleDismiss = useCallback(() => onDismiss(), [onDismiss]);
  return (
    <View style={styles.card} testID="side-answer-card" accessibilityLiveRegion="polite">
      <View style={styles.header}>
        <Text style={styles.question} numberOfLines={2}>
          {`/btw ${value.question}`}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss side answer"
          testID="side-answer-dismiss"
          onPress={handleDismiss}
          hitSlop={8}
        >
          <Text style={styles.dismiss}>Dismiss</Text>
        </Pressable>
      </View>
      <Text selectable style={styles.answer}>
        {value.answer}
      </Text>
      <Text style={styles.footnote}>Not added to this conversation.</Text>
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
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  question: {
    flex: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  dismiss: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  answer: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  footnote: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
