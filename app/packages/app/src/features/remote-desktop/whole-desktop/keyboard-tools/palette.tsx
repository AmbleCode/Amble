import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { createKeyboardToolsController, keyboardToolsAdmitted } from "./controller";
import {
  BASIC_KEYS,
  EDITING_KEYS,
  FUNCTION_KEYS,
  MODIFIERS,
  MODIFIER_LABELS,
  type KeyboardToolKey,
} from "./keys";
import type { DesktopKeyboardToolsProps, KeyboardToolModifier } from "./types";

const REDO_KEY = { key: "z", code: "KeyZ", label: "Redo" };
const SHEET_HEADER = { title: "Keyboard tools" };
const INERT_LAUNCHER = { open: () => {}, expanded: false };
const SHORTCUT_OPTIONS: SegmentedControlOption<"Control" | "Meta">[] = [
  { value: "Control", label: "Ctrl" },
  { value: "Meta", label: "Meta / ⌘" },
];

function ModifierButton({
  modifier,
  selected,
  onToggle,
}: {
  modifier: KeyboardToolModifier;
  selected: boolean;
  onToggle: (modifier: KeyboardToolModifier) => boolean;
}) {
  const onPress = useCallback(() => {
    onToggle(modifier);
  }, [modifier, onToggle]);
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      variant={selected ? "secondary" : "outline"}
      accessibilityLabel={`${MODIFIER_LABELS[modifier]} modifier`}
      accessibilityState={state}
      onPress={onPress}
    >
      {MODIFIER_LABELS[modifier]}
    </Button>
  );
}

function KeyButton({
  toolKey,
  label,
  modifiers,
  onKey,
}: {
  toolKey: KeyboardToolKey;
  label?: string;
  modifiers?: readonly KeyboardToolModifier[];
  onKey: (key: KeyboardToolKey, chord?: readonly KeyboardToolModifier[]) => void;
}) {
  const onPress = useCallback(() => onKey(toolKey, modifiers), [onKey, toolKey, modifiers]);
  return (
    <Button
      variant="outline"
      style={styles.longKey}
      textStyle={styles.longKeyText}
      accessibilityLabel={label ?? toolKey.name ?? toolKey.label}
      onPress={onPress}
    >
      {label ?? toolKey.label}
    </Button>
  );
}

/** Presentation and owned key chords only; the viewer and host retain input authority. */
export function DesktopKeyboardTools(props: DesktopKeyboardToolsProps) {
  if (!props.visible) return null;
  if (!keyboardToolsAdmitted(props.admission)) {
    if (props.launcher) return <View style={styles.root}>{props.launcher(INERT_LAUNCHER)}</View>;
    return (
      <View style={styles.root}>
        <Button variant="outline" disabled>
          Keyboard tools
        </Button>
        <Text style={styles.hint}>
          {!props.admission.controlAllowed
            ? "Take control to use keyboard tools."
            : "Keyboard tools are available when the desktop is connected and ready."}
        </Text>
      </View>
    );
  }
  return <ActiveKeyboardTools key={props.admission.generation} {...props} />;
}

function ActiveKeyboardTools(props: DesktopKeyboardToolsProps) {
  const latest = useRef(props);
  latest.current = props;
  const mounted = useRef(true);
  const [expanded, setExpanded] = useState(false);
  const expandedRef = useRef(expanded);
  expandedRef.current = expanded;
  const [functionsExpanded, setFunctionsExpanded] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [shortcutModifier, setShortcutModifier] = useState(props.shortcutModifier ?? "Control");
  const [controller] = useState(() =>
    createKeyboardToolsController({
      generation: props.admission.generation!,
      getAdmission: () => latest.current.getAdmission(),
      getSender: () => latest.current.sendKey,
      isActive: () => mounted.current && latest.current.visible && expandedRef.current,
    }),
  );
  const selected = useSyncExternalStore(
    controller.subscribe,
    controller.getSelection,
    controller.getSelection,
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // No UI update on disposal. Existing host session teardown is the last fallback.
      controller.cancel();
    };
  }, [controller]);
  const press = useCallback(
    (key: KeyboardToolKey, chord?: readonly KeyboardToolModifier[]) => {
      const outcome = controller.press(key, chord);
      if (outcome === "queued") {
        setFeedback("");
        return;
      }
      setFeedback(
        outcome === "failed"
          ? "Keyboard input could not be sent. Reconnect to try again."
          : "Keyboard tools are unavailable. Check the connection and control permission.",
      );
      if (
        mounted.current &&
        latest.current.getAdmission().generation === latest.current.admission.generation
      ) {
        latest.current.onError?.(
          new Error(outcome === "failed" ? "STREAM_UNAVAILABLE" : "STREAM_INPUT_DENIED"),
        );
      }
    },
    [controller],
  );
  const cancel = useCallback(() => {
    if (!controller.cancel()) {
      setFeedback("Keyboard input could not be released. Reconnect to try again.");
      if (
        mounted.current &&
        latest.current.getAdmission().generation === latest.current.admission.generation
      ) {
        latest.current.onError?.(new Error("STREAM_UNAVAILABLE"));
      }
    }
  }, [controller]);
  const openTools = useCallback(() => {
    setExpanded(true);
    setFunctionsExpanded(false);
  }, []);
  const closeTools = useCallback(() => {
    expandedRef.current = false;
    if (!mounted.current) {
      controller.cancel();
      return;
    }
    cancel();
    setExpanded(false);
    setFunctionsExpanded(false);
  }, [cancel, controller]);
  const changeShortcutModifier = useCallback(
    (value: "Control" | "Meta") => {
      cancel();
      setShortcutModifier(value);
    },
    [cancel],
  );
  const toggleFunctions = useCallback(() => {
    if (functionsExpanded) cancel();
    setFunctionsExpanded(!functionsExpanded);
  }, [functionsExpanded, cancel]);
  const expandedState = useMemo(() => ({ expanded }), [expanded]);
  const functionsState = useMemo(() => ({ expanded: functionsExpanded }), [functionsExpanded]);
  const shortcutLabel = MODIFIER_LABELS[shortcutModifier];
  const shortcutModifiers = useMemo(() => [shortcutModifier], [shortcutModifier]);
  const redoModifiers = useMemo<readonly KeyboardToolModifier[]>(
    () => [shortcutModifier, "Shift"],
    [shortcutModifier],
  );
  return (
    <View style={styles.root} testID="desktop-keyboard-tools">
      {props.launcher ? (
        props.launcher({ open: openTools, expanded })
      ) : (
        <Button variant="outline" onPress={openTools} accessibilityState={expandedState}>
          Keyboard tools
        </Button>
      )}
      <AdaptiveModalSheet
        header={SHEET_HEADER}
        visible={expanded}
        onClose={closeTools}
        onDismiss={closeTools}
        testID="desktop-keyboard-tools-sheet"
      >
        <View style={styles.panel} testID="desktop-keyboard-tools-content">
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {selected.length
              ? `Next key: ${selected.map((value) => MODIFIER_LABELS[value]).join(" + ")}`
              : "Modifiers apply to the next key only."}
          </Text>
          <View style={styles.keys}>
            {MODIFIERS.map((modifier) => (
              <ModifierButton
                key={modifier}
                modifier={modifier}
                selected={selected.includes(modifier)}
                onToggle={controller.toggleModifier}
              />
            ))}
            {selected.length > 0 && (
              <Button variant="ghost" onPress={cancel}>
                Cancel modifiers
              </Button>
            )}
          </View>
          <View style={styles.keys}>
            {BASIC_KEYS.map((key) => (
              <KeyButton key={key.code} toolKey={key} onKey={press} />
            ))}
          </View>
          <Text style={styles.hint}>Editing shortcuts · Meta is Command on a Mac host.</Text>
          <SegmentedControl
            options={SHORTCUT_OPTIONS}
            value={shortcutModifier}
            onValueChange={changeShortcutModifier}
          />
          <View style={styles.keys}>
            {EDITING_KEYS.map((key) => (
              <KeyButton
                key={key.code}
                toolKey={key}
                modifiers={shortcutModifiers}
                onKey={press}
                label={`${shortcutLabel}+${key.key.toUpperCase()} · ${key.label}`}
              />
            ))}
            <KeyButton
              toolKey={REDO_KEY}
              modifiers={redoModifiers}
              onKey={press}
              label={`${shortcutLabel}+Shift+Z · Redo`}
            />
          </View>
          <Button variant="ghost" onPress={toggleFunctions} accessibilityState={functionsState}>
            {functionsExpanded ? "Hide function keys" : "Function keys"}
          </Button>
          {functionsExpanded && (
            <View style={styles.keys}>
              {FUNCTION_KEYS.map((key) => (
                <KeyButton key={key.code} toolKey={key} onKey={press} />
              ))}
            </View>
          )}
          {!!feedback && (
            <Text style={styles.hint} accessibilityLiveRegion="polite">
              {feedback}
            </Text>
          )}
        </View>
      </AdaptiveModalSheet>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { alignSelf: "stretch", minWidth: 0, gap: theme.spacing[2] },
  panel: { minWidth: 0, gap: theme.spacing[3] },
  keys: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  longKey: { maxWidth: "100%" },
  longKeyText: { flexShrink: 1 },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
