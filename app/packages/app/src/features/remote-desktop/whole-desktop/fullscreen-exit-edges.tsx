import { useCallback, useEffect, useState } from "react";
import { Text, View, type AccessibilityActionEvent } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ViewSwitchGesture } from "@/mobile-panels";

/** Reserve only the edges; remote pointer, drag and pinch input keeps the interior. */
export function FullscreenExitEdges({
  active,
  scopeKey,
  onExit,
  showHint = false,
}: {
  active: boolean;
  scopeKey: string;
  onExit(): void;
  showHint?: boolean;
}) {
  const accessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (active && event.nativeEvent.actionName === "activate") onExit();
    },
    [active, onExit],
  );
  if (!active) return null;
  return (
    <View
      pointerEvents="box-none"
      style={StyleSheet.absoluteFillObject}
      testID="desktop-fullscreen-edges"
    >
      <ViewSwitchGesture style={styles.left} scopeKey={scopeKey} onSwipeRight={onExit}>
        <View
          style={StyleSheet.absoluteFillObject}
          accessible
          accessibilityRole="button"
          accessibilityLabel="Exit full screen"
          accessibilityHint="Swipe inward from the edge to show desktop controls."
          accessibilityActions={[{ name: "activate", label: "Exit full screen" }]}
          onAccessibilityAction={accessibilityAction}
          onAccessibilityTap={onExit}
          testID="desktop-fullscreen-left-edge"
        />
      </ViewSwitchGesture>
      <ViewSwitchGesture style={styles.right} scopeKey={scopeKey} onSwipeLeft={onExit}>
        <View style={StyleSheet.absoluteFillObject} testID="desktop-fullscreen-right-edge" />
      </ViewSwitchGesture>
      {showHint && <SwipeHint />}
    </View>
  );
}

function SwipeHint() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), 3000);
    return () => clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return (
    <View style={styles.hint} pointerEvents="none">
      <Text style={styles.hintText} accessibilityLiveRegion="polite">
        Swipe inward from either edge to exit full screen
      </Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  left: { position: "absolute", top: 0, bottom: 0, left: 0, width: theme.spacing[6] },
  right: { position: "absolute", top: 0, bottom: 0, right: 0, width: theme.spacing[6] },
  hint: {
    position: "absolute",
    top: theme.spacing[6],
    left: theme.spacing[8],
    right: theme.spacing[8],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface0,
  },
  hintText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, textAlign: "center" },
}));
