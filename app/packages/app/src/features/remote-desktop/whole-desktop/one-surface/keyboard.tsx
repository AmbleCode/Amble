import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  PanResponder,
  Platform,
  Text,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { remoteDesktopViewerResources } from "@/i18n/resources/remote-desktop-viewer";
import { createKeyboardToolsController } from "../keyboard-tools/controller";
import type {
  KeyboardToolsAdmission,
  KeyboardToolsLauncherState,
  KeyboardToolSender,
} from "../keyboard-tools/types";
import type { TrackpadContact, TrackpadPhase } from "../trackpad-gesture";
import { createPointerAccelerator } from "./accelerate";
import { createOneSurfaceGesture } from "./gesture";
import { SURFACE_ROWS, surfaceKeyAt, type SurfaceControl, type SurfaceKey } from "./layout";

export interface OneSurfaceKeyboardProps {
  admission: KeyboardToolsAdmission;
  getAdmission(): KeyboardToolsAdmission;
  sendKey: KeyboardToolSender;
  /** The same switch the pad has: contacts reach the pointer only while input is allowed. */
  enabled: boolean;
  accelerate: boolean;
  launcher: KeyboardToolsLauncherState;
  onContact(phase: TrackpadPhase, contact: TrackpadContact, width: number, height: number): void;
  /** Called after a key was sent, so a viewer can return focus to the remote video. */
  onKeySent?(): void;
  onError?(error: unknown): void;
}

const webInteractionStyle: (ViewStyle & { touchAction?: "none"; userSelect?: "none" }) | undefined =
  Platform.OS === "web" ? { touchAction: "none", userSelect: "none" } : undefined;

type Translate = (key: string, vars?: Record<string, string>) => string;
function useSurfaceText(): Translate {
  const { t } = useTranslation();
  return useCallback(
    (key, vars) => {
      const fallback = key
        .split(".")
        .reduce<unknown>(
          (node, part) => (node as Record<string, unknown> | undefined)?.[part],
          remoteDesktopViewerResources.en,
        );
      return String(
        t(`remoteDesktopViewer.${key}`, { defaultValue: String(fallback ?? key), ...vars }),
      );
    },
    [t],
  );
}

const MODIFIER_NAMES = { Shift: "shift", Control: "ctrl", Alt: "alt", Meta: "meta" } as const;

function controlName(control: SurfaceControl, text: Translate): string {
  if (control.type === "modifier") return text(`keyboard.${MODIFIER_NAMES[control.modifier]}`);
  if (control.type === "tools") return control.label;
  return control.name ? text(`keyboard.${control.name}`) : (control.key.name ?? control.label);
}

function SurfaceKeyView({
  item,
  total,
  selected,
  pressed,
  name,
  onActivate,
}: {
  item: SurfaceKey;
  total: number;
  selected: boolean;
  pressed: boolean;
  name: string;
  onActivate(control: SurfaceControl): void;
}) {
  const style = useMemo(
    () => [
      styles.key,
      { flexGrow: item.weight / total },
      (selected || pressed) && styles.keyActive,
    ],
    [item.weight, total, selected, pressed],
  );
  const state = useMemo(() => ({ selected }), [selected]);
  const onAccessibilityTap = useCallback(() => onActivate(item.control), [onActivate, item]);
  return (
    <View
      style={style}
      accessible
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={state}
      onAccessibilityTap={onAccessibilityTap}
      testID={item.control.id}
      pointerEvents="none"
    >
      <Text style={styles.keyText}>{item.control.label}</Text>
    </View>
  );
}

/**
 * One surface for typing and pointing. A tap on a key types it; sliding across the keys moves the
 * pointer with the trackpad's own contacts and sensitivity. Keys leave through the Keyboard tools
 * controller, so view-only sessions, lost control and lost connections send nothing, and the
 * viewer's input owner still decides everything the pointer does.
 */
export function OneSurfaceKeyboard(props: OneSurfaceKeyboardProps) {
  const text = useSurfaceText();
  const latest = useRef(props);
  latest.current = props;
  const mounted = useRef(true);
  const size = useRef({ width: 0, height: 0 });
  const [feedback, setFeedback] = useState("");
  const [pressedId, setPressedId] = useState<string | null>(null);
  const [controller] = useState(() =>
    createKeyboardToolsController({
      generation: props.admission.generation ?? "none",
      getAdmission: () => latest.current.getAdmission(),
      getSender: () => latest.current.sendKey,
      isActive: () => mounted.current,
    }),
  );
  const selection = useSyncExternalStore(
    controller.subscribe,
    controller.getSelection,
    controller.getSelection,
  );
  const accelerator = useMemo(() => createPointerAccelerator(), []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.cancel();
    };
  }, [controller]);
  const activate = useCallback(
    (control: SurfaceControl) => {
      const current = latest.current;
      if (control.type === "tools") {
        controller.cancel();
        current.launcher.open();
        return;
      }
      if (control.type === "modifier") {
        if (!controller.toggleModifier(control.modifier))
          setFeedback(text("keyboard.needsControl"));
        else setFeedback("");
        return;
      }
      const outcome = controller.press(control.key);
      if (outcome === "queued") {
        setFeedback("");
        current.onKeySent?.();
        return;
      }
      setFeedback(text(outcome === "failed" ? "keyboard.sendFailed" : "keyboard.needsControl"));
      current.onError?.(
        new Error(outcome === "failed" ? "STREAM_UNAVAILABLE" : "STREAM_INPUT_DENIED"),
      );
    },
    [controller, text],
  );
  const gesture = useMemo(
    () =>
      createOneSurfaceGesture({
        allowed: () => latest.current.enabled,
        tap: (point) => {
          const key = surfaceKeyAt(SURFACE_ROWS, size.current, point);
          if (key) activate(key.control);
        },
        contact: (phase, contact) =>
          latest.current.onContact(phase, contact, size.current.width, size.current.height),
        pressed: (point) =>
          setPressedId(
            point ? (surfaceKeyAt(SURFACE_ROWS, size.current, point)?.control.id ?? null) : null,
          ),
        accelerator: () => (latest.current.accelerate ? accelerator : null),
      }),
    [activate, accelerator],
  );
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => latest.current.enabled,
        onMoveShouldSetPanResponder: () => latest.current.enabled,
        onPanResponderGrant: (event, state) =>
          gesture.begin(state, {
            x: event.nativeEvent.locationX,
            y: event.nativeEvent.locationY,
          }),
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
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    size.current = event.nativeEvent.layout;
  }, []);
  return (
    <View style={styles.root} testID="desktop-one-surface">
      {!!feedback && (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {feedback}
        </Text>
      )}
      <View
        {...pan.panHandlers}
        style={[styles.surface, webInteractionStyle]}
        onLayout={onLayout}
        accessibilityLabel={text("keyboard.name")}
        accessibilityHint={text("keyboard.hint")}
        testID="desktop-one-surface-keys"
      >
        {SURFACE_ROWS.map((row) => {
          const total = row.reduce((sum, key) => sum + key.weight, 0);
          return (
            <View key={row[0].control.id} style={styles.row} pointerEvents="none">
              {row.map((item) => (
                <SurfaceKeyView
                  key={item.control.id}
                  item={item}
                  total={total}
                  name={controlName(item.control, text)}
                  selected={
                    item.control.type === "modifier" && selection.includes(item.control.modifier)
                  }
                  pressed={pressedId === item.control.id}
                  onActivate={activate}
                />
              ))}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { backgroundColor: theme.colors.surface0 },
  feedback: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
  },
  surface: { padding: theme.spacing[1], gap: theme.spacing[1] },
  row: { flexDirection: "row", gap: theme.spacing[1], height: 38 },
  key: {
    flexBasis: 0,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  keyActive: { backgroundColor: theme.colors.surface3 },
  keyText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
}));
