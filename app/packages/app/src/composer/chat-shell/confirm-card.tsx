import { type ReactElement, useCallback, useState } from "react";
import {
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  Text,
  View,
} from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { visibleCommand } from "./visible-command";

/** Layout sizes are fractional; this much short of the end still counts as the end. */
const END_SLACK = 2;

export function ShellConfirmCard({
  command,
  onRun,
  onSendAsMessage,
}: {
  command: string;
  onRun: () => void;
  onSendAsMessage: () => void;
}): ReactElement {
  // Run waits until all of the command has been on screen: it fits, or it was scrolled to the end.
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const [reachedEnd, setReachedEnd] = useState(false);
  const measured = viewport > 0 && content > 0;
  const seen = reachedEnd || (measured && content <= viewport + END_SLACK);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setViewport(event.nativeEvent.layout.height);
  }, []);
  const handleContentSize = useCallback((_width: number, height: number) => {
    setContent(height);
  }, []);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - END_SLACK)
      setReachedEnd(true);
  }, []);
  return (
    <View style={styles.card} testID="chat-shell-confirm" accessibilityLiveRegion="polite">
      <ScrollView
        style={styles.scroll}
        nestedScrollEnabled
        persistentScrollbar
        onLayout={handleLayout}
        onContentSizeChange={handleContentSize}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <Text selectable style={styles.command} testID="chat-shell-command">
          {visibleCommand(command)}
        </Text>
      </ScrollView>
      {measured && !seen ? (
        <Text style={styles.hint} testID="chat-shell-scroll-hint">
          Scroll to the end of the command to run it.
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          testID="chat-shell-run"
          onPress={onRun}
          disabled={!seen}
          hitSlop={8}
        >
          <Text style={seen ? styles.action : styles.actionDisabled}>Run</Text>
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
  scroll: {
    maxHeight: 240,
  },
  command: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    color: theme.colors.foregroundMuted,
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
  actionDisabled: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
