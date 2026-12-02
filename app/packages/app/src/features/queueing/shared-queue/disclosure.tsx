import { useCallback, useMemo, type ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { ScrollView } from "@/components/ui/scroll-view";
import { Button } from "@/components/ui/button";
import { toggleQueueClosed, usePublishQueueCount, useQueueDisclosure } from "./disclosure-state";

const expandedState = { expanded: true };
const closedState = { expanded: false };

export function queueToggleLabel(closed: boolean, count: number): string {
  return closed
    ? `Open queue, ${count} queued ${count === 1 ? "request" : "requests"}`
    : "Close queue";
}

/** Requests from this count up share a bounded scroll area; phones scroll sooner. */
const SCROLL_THRESHOLD = 4;
const COMPACT_SCROLL_THRESHOLD = 2;

/** Owns presentation only; hidden requests stay in the existing queue. */
export function QueueDisclosure<T extends { key: string }>({
  scope,
  items,
  renderItem,
}: {
  scope: string;
  items: readonly T[];
  renderItem(item: T): ReactNode;
}) {
  const compact = useIsCompactFormFactor();
  const { height } = useWindowDimensions();
  const { closed, hosted } = useQueueDisclosure(scope);
  usePublishQueueCount(scope, items.length);
  const scrollable = items.length >= (compact ? COMPACT_SCROLL_THRESHOLD : SCROLL_THRESHOLD);
  const toggleClosed = useCallback(() => toggleQueueClosed(scope), [scope]);
  const scrollStyle = useMemo(
    () => [
      styles.scroll,
      scrollable
        ? {
            maxHeight: Math.max(96, Math.min(360, height * 0.4)),
          }
        : undefined,
    ],
    [scrollable, height],
  );
  return (
    <View style={styles.container}>
      {hosted ? null : (
        <View style={styles.controls}>
          <Button
            variant="ghost"
            size={compact ? "md" : "sm"}
            onPress={toggleClosed}
            accessibilityLabel={queueToggleLabel(closed, items.length)}
            accessibilityState={closed ? closedState : expandedState}
            testID="pending-queue-toggle"
          >
            {closed ? `Queue (${items.length})` : "Close queue"}
          </Button>
        </View>
      )}
      {!closed ? (
        <ScrollView
          testID="pending-queue-scroll"
          accessibilityLabel="Queued messages"
          tabIndex={scrollable ? 0 : -1}
          style={scrollStyle}
          scrollEnabled={scrollable}
          showsVerticalScrollIndicator={scrollable}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {items.map((item, index) => (
            <View key={item.key} style={index > 0 ? styles.spacing : undefined}>
              {renderItem(item)}
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[1] },
  controls: { alignItems: "flex-start" },
  scroll: { flexGrow: 0, flexShrink: 1 },
  // Spacing lives on a wrapper margin because a `gap` in a ScrollView's
  // `contentContainerStyle` is not applied on every platform.
  spacing: { marginTop: theme.spacing[1.5] },
}));
