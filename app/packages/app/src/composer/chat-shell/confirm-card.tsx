import { type ReactElement } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";

export function ShellConfirmCard({
  command,
  onRun,
  onSendAsMessage,
}: {
  command: string;
  onRun: () => void;
  onSendAsMessage: () => void;
}): ReactElement {
  return (
    <View style={styles.card} testID="chat-shell-confirm" accessibilityLiveRegion="polite">
      <Text style={styles.command} numberOfLines={6}>
        {command}
      </Text>
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" testID="chat-shell-run" onPress={onRun} hitSlop={8}>
          <Text style={styles.action}>Run</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="chat-shell-send-as-message"
          onPress={onSendAsMessage}
          hitSlop={8}
        >
          <Text style={styles.action}>Send as message</Text>
        </Pressable>
      </View>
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
  command: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[4],
  },
  action: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
