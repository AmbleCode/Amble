import { type ReactElement } from "react";
import { ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import type { ShellRun } from "./store";

export function shellRunStatus(run: ShellRun): string {
  const { result } = run;
  if (!result) return "Running…";
  if (result.error) return result.error;
  if (result.timedOut) return "Stopped after 2 minutes.";
  if (result.exitCode === null) return "Stopped.";
  return result.exitCode === 0 ? "Done." : `Exit code ${result.exitCode}.`;
}

export function ShellRunCard({
  value,
  onDismiss,
}: {
  value: ShellRun;
  onDismiss: () => void;
}): ReactElement {
  const output = value.result?.output.trimEnd();
  return (
    <View style={styles.card} testID="chat-shell-card" accessibilityLiveRegion="polite">
      <View style={styles.header}>
        <Text style={styles.command} numberOfLines={2}>
          {`!${value.command}`}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss command output"
          testID="chat-shell-dismiss"
          onPress={onDismiss}
          hitSlop={8}
        >
          <Text style={styles.muted}>Dismiss</Text>
        </Pressable>
      </View>
      {output ? (
        <ScrollView style={styles.scroll}>
          <Text selectable style={styles.output} testID="chat-shell-output">
            {value.result?.truncated ? `…\n${output}` : output}
          </Text>
        </ScrollView>
      ) : null}
      <Text style={styles.muted} testID="chat-shell-status">
        {shellRunStatus(value)}
      </Text>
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
  command: {
    flex: 1,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  scroll: {
    maxHeight: 240,
  },
  output: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
