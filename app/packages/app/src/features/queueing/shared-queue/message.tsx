import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { ScrollView } from "@/components/ui/scroll-view";

/** A single attachment header, independent of the message reader. */
export function QueueAttachments({
  count,
  previews,
  inline = false,
}: {
  count: number;
  previews?: ReactNode;
  inline?: boolean;
}) {
  const attachmentStyle = useMemo(
    () => (inline ? [styles.attachments, styles.inlineAttachments] : styles.attachments),
    [inline],
  );
  const summary = count ? `${count} attachment${count === 1 ? "" : "s"}` : undefined;
  const node = previews ?? (summary ? <Text style={styles.meta}>{summary}</Text> : null);
  return node ? (
    <View style={attachmentStyle} testID="queued-message-attachments">
      {node}
    </View>
  ) : null;
}

function sourceStatus(online: boolean, hostOwned?: boolean): string {
  if (hostOwned) return " · Held on host";
  if (!online) return " · Device offline";
  return "";
}

/** Reads the current row without taking ownership of its draft or delivery. */
export function QueueMessage({
  text,
  sourceLabel,
  online,
  hostOwned,
  attachmentCount,
  attachmentPreviews,
  description,
}: {
  text: string;
  sourceLabel: string;
  online: boolean;
  hostOwned?: boolean;
  attachmentCount: number;
  /** Locally-owned attachment previews. Shared rows fall back to the count. */
  attachmentPreviews?: ReactNode;
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  const [previewHeight, setPreviewHeight] = useState(0);
  const [fullTextHeight, setFullTextHeight] = useState(0);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const measurePreview = useCallback((event: LayoutChangeEvent) => {
    setPreviewHeight(event.nativeEvent.layout.height);
  }, []);
  const measureFullText = useCallback((event: LayoutChangeEvent) => {
    setFullTextHeight(event.nativeEvent.layout.height);
  }, []);
  const { height } = useWindowDimensions();
  const disclosureState = useMemo(() => ({ expanded: open }), [open]);
  const scrollStyle = useMemo(
    () => [styles.scroll, { maxHeight: Math.max(96, Math.min(360, height * 0.4)) }],
    [height],
  );
  const messageText = text || "Attachment request";
  // A two-line preview that shows every line has nothing left to reveal, so it
  // stays static. The hidden copy without a line limit reports the full height;
  // until both measurements land the preview stays non-interactive rather than
  // offering a reader that would show the same text.
  const expandable = fullTextHeight > previewHeight + 1;
  const preview = (
    <>
      <Text
        testID="queued-message-preview"
        style={styles.text}
        numberOfLines={2}
        ellipsizeMode="tail"
        onLayout={measurePreview}
      >
        {messageText}
      </Text>
      {description ? <Text style={styles.meta}>{description}</Text> : null}
    </>
  );
  let previewSurface: ReactNode;
  if (open) {
    previewSurface = (
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`Collapse message from ${sourceLabel}`}
        accessibilityHint="Returns to the message preview"
        accessibilityState={disclosureState}
        style={styles.preview}
      >
        <Text style={styles.collapse}>Collapse message</Text>
      </Pressable>
    );
  } else if (expandable) {
    previewSurface = (
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={`Read queued message from ${sourceLabel}`}
        accessibilityHint="Expands the full message here"
        accessibilityState={disclosureState}
        style={styles.preview}
      >
        {preview}
      </Pressable>
    );
  } else {
    previewSurface = <View style={styles.preview}>{preview}</View>;
  }
  return (
    <View style={styles.container}>
      <QueueAttachments count={attachmentCount} previews={attachmentPreviews} />
      {previewSurface}
      <View
        style={styles.measure}
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={styles.text} onLayout={measureFullText} testID="queued-message-measure">
          {messageText}
        </Text>
      </View>
      {open ? (
        <ScrollView
          testID="queued-message-expanded"
          accessibilityLabel={`Full queued message from ${sourceLabel}`}
          tabIndex={0}
          style={scrollStyle}
          contentContainerStyle={styles.content}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.meta}>
            {sourceLabel}
            {sourceStatus(online, hostOwned)}
          </Text>
          <Text selectable style={styles.fullText} testID="queued-message-full-text">
            {messageText}
          </Text>
          {description ? <Text style={styles.meta}>{description}</Text> : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { flex: 1, minWidth: 0 },
  attachments: {
    minWidth: 0,
    maxWidth: "100%",
    flexShrink: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
  },
  inlineAttachments: { flexGrow: 1, flexBasis: 48, minWidth: 48 },
  preview: { minHeight: 44, justifyContent: "center", gap: theme.spacing[1] },
  collapse: { color: theme.colors.accent, fontSize: theme.fontSize.sm },
  measure: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: theme.spacing[2], paddingBottom: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  fullText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  meta: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
