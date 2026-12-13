import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { View } from "react-native";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { botsColor } from "../tokens";
import { buttonGlyph } from "./icon";
import { notePersonPress } from "../../seams/person";
import type { SwipeAction } from "./swipe-row";
import { translateLabel, useBotsLocale } from "../strings";

export type { SwipeAction } from "./swipe-row";

/** The one row whose action shows, so swiping a second row puts the first away. */
let shown: { close: () => void } | null = null;

/** Room the action's button takes. */
const SIZE = 52;

const ACTIVATE = "activate-swipe";

/**
 * A row that swipes left for one action: the row slides, the action's button sits in the room it
 * leaves, and only a press on that button does it. A screen reader offers the same action on the
 * row.
 */
export function SwipeRow({
  action,
  disabled,
  children,
}: {
  action?: SwipeAction;
  disabled?: boolean;
  children: ReactNode;
}) {
  const swipeable = useRef<SwipeableMethods>(null);
  const self = useRef({ close: () => swipeable.current?.close() }).current;
  useEffect(
    () => () => {
      if (shown === self) shown = null;
    },
    [self],
  );
  const act = useCallback(() => {
    self.close();
    notePersonPress();
    action?.onPress();
  }, [action, self]);
  const willOpen = useCallback(() => {
    if (shown !== self) shown?.close();
    shown = self;
  }, [self]);
  const closed = useCallback(() => {
    if (shown === self) shown = null;
  }, [self]);
  const locale = useBotsLocale();
  const actionLabel = action ? translateLabel(action.label, locale) : undefined;
  const accessibilityActions = useMemo(
    () => [{ name: ACTIVATE, label: actionLabel ?? "" }],
    [actionLabel],
  );
  const glyph = useMemo(() => (action ? buttonGlyph(action.icon) : null), [action]);
  const renderAction = useCallback(
    () => (
      <View style={styles.action}>
        <Button
          variant={action?.tone === "danger" ? "destructive" : "secondary"}
          shape="round"
          leftIcon={glyph}
          accessibilityLabel={actionLabel}
          onPress={act}
        />
      </View>
    ),
    [act, actionLabel, action?.tone, glyph],
  );
  if (!action) return children;
  return (
    <Swipeable
      ref={swipeable}
      enabled={!disabled}
      overshootRight={false}
      rightThreshold={SIZE / 2}
      onSwipeableWillOpen={willOpen}
      onSwipeableClose={closed}
      renderRightActions={renderAction}
    >
      <View
        style={styles.ground}
        accessibilityActions={accessibilityActions}
        onAccessibilityAction={act}
      >
        {children}
      </View>
    </Swipeable>
  );
}

const styles = StyleSheet.create((theme) => ({
  ground: { backgroundColor: botsColor(theme, "background") },
  action: {
    width: SIZE + theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
  },
}));
