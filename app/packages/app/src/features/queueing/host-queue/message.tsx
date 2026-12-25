import { useCallback, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { ScrollView } from "@/components/ui/scroll-view";

/** A queued message's text: two lines, expanding in place when there is more to read. */
export function QueueMessageText({ text }: { text: string }): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [previewHeight, setPreviewHeight] = useState(0);
  const [fullHeight, setFullHeight] = useState(0);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const measurePreview = useCallback((event: LayoutChangeEvent) => {
    setPreviewHeight(event.nativeEvent.layout.height);
  }, []);
  const measureFull = useCallback((event: LayoutChangeEvent) => {
    setFullHeight(event.nativeEvent.layout.height);
  }, []);
  const { height } = useWindowDimensions();
  const state = useMemo(() => ({ expanded: open }), [open]);
  const scrollStyle = useMemo(
    () => [styles.scroll, { maxHeight: Math.max(96, Math.min(360, height * 0.4)) }],
    [height],
  );
  // Only a preview that cuts text off is tappable; the hidden copy reports the full height.
  const expandable = fullHeight > previewHeight + 1;
  const preview = (
    <Text
      testID="queued-message-preview"
      style={styles.text}
      numberOfLines={2}
      ellipsizeMode="tail"
      onLayout={measurePreview}
    >
      {text}
    </Text>
  );
  let surface: ReactNode = preview;
  if (open) {
    surface = (
      <PressHighlight
        onPress={toggle}
        highlightStyle={styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={t("heldQueue.collapse")}
        accessibilityState={state}
      >
        <Text style={styles.collapse}>{t("heldQueue.collapse")}</Text>
      </PressHighlight>
    );
  } else if (expandable) {
    surface = (
      <PressHighlight
        onPress={toggle}
        highlightStyle={styles.pressed}
        accessibilityRole="button"
        accessibilityLabel={t("heldQueue.read")}
        accessibilityState={state}
      >
        {preview}
      </PressHighlight>
    );
  }
  return (
    <View style={styles.container}>
      {surface}
      <View
        style={styles.measure}
        pointerEvents="none"
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={styles.text} onLayout={measureFull}>
          {text}
        </Text>
      </View>
      {open ? (
        <ScrollView
          testID="queued-message-expanded"
          accessibilityLabel={t("heldQueue.full")}
          tabIndex={0}
          style={scrollStyle}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          <Text selectable style={styles.fullText} testID="queued-message-full-text">
            {text}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  pressed: { backgroundColor: theme.colors.surface2 },
  // The hidden measuring copy is as tall as the whole message. Clip it so it cannot stretch the
  // queue's scroll area past the rows.
  container: { minWidth: 0, overflow: "hidden" },
  collapse: { color: theme.colors.accent, fontSize: theme.fontSize.sm },
  measure: { position: "absolute", top: 0, left: 0, right: 0, opacity: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  fullText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
}));
