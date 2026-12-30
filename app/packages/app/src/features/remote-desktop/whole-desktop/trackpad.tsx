import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  PanResponder,
  Platform,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { createPointerAccelerator } from "./one-surface/accelerate";
import {
  createTrackpadGesture,
  type TrackpadContact,
  type TrackpadPhase,
} from "./trackpad-gesture";

interface DesktopTrackpadProps {
  enabled: boolean;
  dragging: boolean;
  onContact(phase: TrackpadPhase, contact: TrackpadContact, width: number, height: number): void;
  onScroll(dx: number, dy: number): void;
  onClick(): void;
  onRightClick(): void;
  onDrag(): void;
  /** Faster travel for quick slides. Absent or false keeps the pointer exactly as the finger moves. */
  accelerate?: boolean;
}

const webInteractionStyle: (ViewStyle & { touchAction?: "none"; userSelect?: "none" }) | undefined =
  Platform.OS === "web" ? { touchAction: "none", userSelect: "none" } : undefined;

/** Presentation only: every operation still passes through the current viewer's input owner. */
export function DesktopTrackpad(props: DesktopTrackpadProps) {
  const disabledState = useMemo(() => ({ disabled: !props.enabled }), [props.enabled]);
  const dragState = useMemo(() => ({ selected: props.dragging }), [props.dragging]);
  const latest = useRef(props);
  latest.current = props;
  const size = useRef({ width: 0, height: 0 });
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    size.current = event.nativeEvent.layout;
  }, []);
  const accelerator = useMemo(() => createPointerAccelerator(), []);
  const gesture = useMemo(
    () =>
      createTrackpadGesture({
        shape: () => (latest.current.accelerate ? accelerator : null),
        allowed: () => latest.current.enabled,
        contact: (phase, contact) =>
          latest.current.onContact(phase, contact, size.current.width, size.current.height),
        scroll: (dx, dy) => latest.current.onScroll(dx, dy),
      }),
    [accelerator],
  );
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => latest.current.enabled,
        onMoveShouldSetPanResponder: () => latest.current.enabled,
        onPanResponderGrant: (_event, state) => gesture.begin(state),
        onPanResponderStart: (_event, state) => gesture.move(state),
        onPanResponderMove: (_event, state) => gesture.move(state),
        onPanResponderRelease: (_event, state) => gesture.end(state),
        onPanResponderTerminate: () => gesture.cancel(),
        onPanResponderTerminationRequest: () => false,
      }),
    [gesture],
  );
  useEffect(() => {
    if (!props.enabled) gesture.cancel();
  }, [props.enabled, gesture]);
  useEffect(() => () => gesture.cancel(), [gesture]);
  return (
    <View style={styles.root} testID="desktop-trackpad">
      <View
        {...pan.panHandlers}
        style={[styles.pad, webInteractionStyle]}
        onLayout={handleLayout}
        accessibilityLabel="Remote Desktop trackpad"
        accessibilityHint="Slide to move the pointer, tap to click, or slide two fingers to scroll."
        accessibilityState={disabledState}
        testID="desktop-trackpad-surface"
      >
        <Text style={styles.title}>Trackpad</Text>
        <Text style={styles.hint}>Slide to move · Tap to click · Two fingers to scroll</Text>
      </View>
      <View style={styles.actions}>
        <Button size="md" variant="outline" disabled={!props.enabled} onPress={props.onClick}>
          Click
        </Button>
        <Button size="md" variant="outline" disabled={!props.enabled} onPress={props.onRightClick}>
          Right-click
        </Button>
        <Button
          size="md"
          variant="outline"
          disabled={!props.enabled}
          onPress={props.onDrag}
          accessibilityState={dragState}
        >
          {props.dragging ? "Release drag" : "Hold to drag"}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    padding: theme.spacing[2],
    gap: theme.spacing[2],
    backgroundColor: theme.colors.surface0,
  },
  pad: {
    minHeight: 112,
    justifyContent: "center",
    alignItems: "center",
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, textAlign: "center" },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
}));
