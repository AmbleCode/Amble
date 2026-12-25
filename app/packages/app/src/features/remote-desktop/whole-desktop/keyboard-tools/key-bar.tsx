import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import {
  KeyboardToggleKey,
  VirtualKeyBar,
  VirtualKeyButton,
  VirtualKeyRow,
} from "@/components/virtual-key-bar";
import {
  desktopKeyBarResources,
  type DesktopKeyBarStrings,
} from "@/i18n/resources/desktop-key-bar";
import { createKeyboardToolsController, keyboardToolsAdmitted } from "./controller";
import {
  REMOTE_PASTE_KEY,
  getDesktopKeyBarControlId,
  pasteChord,
  remoteKeyFor,
  remoteModifierFor,
  resolveDesktopKeyBarRows,
  type DesktopKeyBarControl,
} from "./bar-model";
import type { KeyboardToolKey } from "./keys";
import type { KeyboardToolModifier, KeyboardToolSender, KeyboardToolsAdmission } from "./types";

export interface DesktopKeyBarProps {
  admission: KeyboardToolsAdmission;
  getAdmission: () => KeyboardToolsAdmission;
  sendKey: KeyboardToolSender;
  /** The Keyboard tools sheet is open and owns input; the bar steps aside. */
  expanded: boolean;
  onOpenTools: () => void;
  /** Absent where the viewer has no text field to raise the system keyboard with. */
  onToggleKeyboard?: () => void;
  keyboardVisible?: boolean;
  /** Called after a key was sent so a viewer can return focus to the remote video. */
  onKeySent?: () => void;
  onError?: (error: unknown) => void;
  /**
   * Ctrl+Alt+Del. Pass it ONLY when the computer reported the capability for this device;
   * without it no such button exists. Returns false when nothing was sent.
   */
  onSecureAttention?: () => boolean;
  /** The computer's operating system, when the session reports it. */
  hostPlatform?: string | null;
}

type Translate = (key: keyof DesktopKeyBarStrings, vars?: Record<string, string>) => string;

function useKeyBarText(): Translate {
  const { t } = useTranslation();
  return useCallback(
    (key, vars) => {
      let text = String(
        t(`desktopKeyBar.${key}`, { defaultValue: desktopKeyBarResources.en[key], ...vars }),
      );
      // Without a loaded catalog the default is returned as written.
      for (const [name, value] of Object.entries(vars ?? {}))
        text = text.replaceAll(`{{${name}}}`, value);
      return text;
    },
    [t],
  );
}

const KEY_LABEL: Record<string, keyof DesktopKeyBarStrings> = {
  esc: "escape",
  tab: "tab",
  enter: "enter",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
};

interface BarViewProps {
  disabled: boolean;
  selection: readonly KeyboardToolModifier[];
  keyboardVisible: boolean;
  canToggleKeyboard: boolean;
  feedback: string;
  onKey: (key: KeyboardToolKey) => void;
  onModifier: (modifier: KeyboardToolModifier) => void;
  onPaste: () => void;
  onTools: () => void;
  onToggleKeyboard: () => void;
  /** Present only when the Ctrl+Alt+Del button may be drawn. */
  onSecureAttention?: () => void;
}

function RemoteKey({
  id,
  button,
  label,
  disabled,
  onKey,
}: {
  id: string;
  button: { key: string; label: string };
  label: string;
  disabled: boolean;
  onKey: (key: KeyboardToolKey) => void;
}) {
  const onPress = useCallback(() => onKey(remoteKeyFor(button)), [onKey, button]);
  return (
    <VirtualKeyButton
      label={button.label}
      accessibilityLabel={label}
      testID={id}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

function RemoteModifier({
  id,
  modifier,
  label,
  hint,
  selected,
  disabled,
  onModifier,
}: {
  id: string;
  modifier: KeyboardToolModifier;
  label: string;
  hint: string;
  selected: boolean;
  disabled: boolean;
  onModifier: (modifier: KeyboardToolModifier) => void;
}) {
  const onPress = useCallback(() => onModifier(modifier), [onModifier, modifier]);
  return (
    <VirtualKeyButton
      label={label}
      accessibilityLabel={label}
      accessibilityHint={hint}
      testID={id}
      selected={selected}
      disabled={disabled}
      onPress={onPress}
    />
  );
}

/** Draws the shared key bar; what each press does is decided by its owner. */
function KeyBarView(props: BarViewProps) {
  const text = useKeyBarText();
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const next = event.nativeEvent.layout.width;
    if (next > 0) setWidth(next);
  }, []);
  const rows = useMemo(
    () =>
      resolveDesktopKeyBarRows({
        availableWidth: width,
        fontScale,
        canToggleKeyboard: props.canToggleKeyboard,
        secureAttention: Boolean(props.onSecureAttention),
      }),
    [width, fontScale, props.canToggleKeyboard, props.onSecureAttention],
  );
  const { disabled, selection, onKey, onModifier } = props;
  const modifierLabel = useCallback(
    (modifier: KeyboardToolModifier) =>
      text(modifier === "Control" ? "ctrl" : (modifier.toLowerCase() as "alt" | "shift" | "meta")),
    [text],
  );
  const renderControl = (control: DesktopKeyBarControl) => {
    const id = getDesktopKeyBarControlId(control);
    switch (control.type) {
      case "key":
        return (
          <RemoteKey
            key={id}
            id={id}
            button={control.button}
            label={text(KEY_LABEL[control.button.id] ?? "enter")}
            disabled={disabled}
            onKey={onKey}
          />
        );
      case "modifier":
      case "meta": {
        const modifier = control.type === "meta" ? "Meta" : remoteModifierFor(control.modifier);
        return (
          <RemoteModifier
            key={id}
            id={id}
            modifier={modifier}
            label={modifierLabel(modifier)}
            hint={text(modifier === "Meta" ? "metaHint" : "modifierHint")}
            selected={selection.includes(modifier)}
            disabled={disabled}
            onModifier={onModifier}
          />
        );
      }
      case "paste":
        return (
          <VirtualKeyButton
            key={id}
            label={text("paste")}
            accessibilityLabel={text("pasteLabel")}
            accessibilityHint={text("pasteHint")}
            testID={id}
            disabled={disabled}
            onPress={props.onPaste}
          />
        );
      case "keyboardToggle":
        return (
          <KeyboardToggleKey
            key={id}
            isKeyboardVisible={props.keyboardVisible}
            onToggle={props.onToggleKeyboard}
            showLabel={text("showKeyboard")}
            hideLabel={text("hideKeyboard")}
            testID={id}
            disabled={disabled}
          />
        );
      case "tools":
        return (
          <VirtualKeyButton
            key={id}
            label={text("more")}
            accessibilityLabel={text("tools")}
            accessibilityHint={text("toolsHint")}
            testID={id}
            disabled={disabled}
            onPress={props.onTools}
          />
        );
      case "secureAttention":
        return (
          <VirtualKeyButton
            key={id}
            label="Ctrl+Alt+Del"
            accessibilityLabel="Ctrl+Alt+Del"
            testID={id}
            disabled={disabled}
            onPress={props.onSecureAttention ?? noop}
          />
        );
    }
  };
  const pending = selection.length
    ? text("pending", { keys: selection.map(modifierLabel).join(" + ") })
    : "";
  return (
    <View accessibilityRole="toolbar" accessibilityLabel={text("name")} testID="desktop-key-bar">
      {!!props.feedback && (
        <Text style={styles.feedback} accessibilityLiveRegion="polite">
          {props.feedback}
        </Text>
      )}
      <VirtualKeyBar onRowsLayout={onLayout} testID="desktop-key-bar-keys">
        {rows.map((row) => (
          <VirtualKeyRow key={row.map(getDesktopKeyBarControlId).join(":")}>
            {row.map(renderControl)}
          </VirtualKeyRow>
        ))}
      </VirtualKeyBar>
      <Text
        style={styles.announce}
        accessibilityLiveRegion="polite"
        testID="desktop-key-bar-pending"
      >
        {pending}
      </Text>
    </View>
  );
}

/** Keys are present but inert, with the reason in view. */
function InertKeyBar(props: DesktopKeyBarProps) {
  const text = useKeyBarText();
  return (
    <KeyBarView
      disabled
      selection={NO_SELECTION}
      keyboardVisible={props.keyboardVisible ?? false}
      canToggleKeyboard={Boolean(props.onToggleKeyboard)}
      feedback={text(props.admission.controlAllowed ? "needsConnection" : "needsControl")}
      onKey={noop}
      onModifier={noop}
      onPaste={noop}
      onTools={noop}
      onToggleKeyboard={noop}
      onSecureAttention={props.onSecureAttention ? noop : undefined}
    />
  );
}

const NO_SELECTION: readonly KeyboardToolModifier[] = [];
function noop() {}

function ActiveKeyBar(props: DesktopKeyBarProps) {
  const text = useKeyBarText();
  const latest = useRef(props);
  latest.current = props;
  const mounted = useRef(true);
  const [feedback, setFeedback] = useState("");
  // The same controller as the sheet: it checks admission for every press and owns releases.
  const [controller] = useState(() =>
    createKeyboardToolsController({
      generation: props.admission.generation!,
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
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.cancel();
    };
  }, [controller]);
  const press = useCallback(
    (key: KeyboardToolKey, chord?: readonly KeyboardToolModifier[]) => {
      const outcome = controller.press(key, chord);
      if (outcome === "queued") {
        setFeedback("");
        latest.current.onKeySent?.();
        return;
      }
      setFeedback(text(outcome === "failed" ? "sendFailed" : "sendDenied"));
      if (
        mounted.current &&
        latest.current.getAdmission().generation === latest.current.admission.generation
      )
        latest.current.onError?.(
          new Error(outcome === "failed" ? "STREAM_UNAVAILABLE" : "STREAM_INPUT_DENIED"),
        );
    },
    [controller, text],
  );
  const onKey = useCallback((key: KeyboardToolKey) => press(key), [press]);
  const onModifier = useCallback(
    (modifier: KeyboardToolModifier) => void controller.toggleModifier(modifier),
    [controller],
  );
  const onPaste = useCallback(
    () => press(REMOTE_PASTE_KEY, pasteChord(controller.getSelection(), props.hostPlatform)),
    [press, controller, props.hostPlatform],
  );
  const onTools = useCallback(() => {
    controller.cancel();
    props.onOpenTools();
  }, [controller, props]);
  const onToggleKeyboard = useCallback(() => props.onToggleKeyboard?.(), [props]);
  const onSecureAttention = useMemo(
    () =>
      props.onSecureAttention
        ? () => {
            // Held modifiers must not ride along into a different shortcut.
            controller.cancel();
            const sent = latest.current.onSecureAttention?.() === true;
            setFeedback(sent ? "" : text("sendDenied"));
            if (sent) latest.current.onKeySent?.();
          }
        : undefined,
    [props.onSecureAttention, controller, text],
  );
  return (
    <KeyBarView
      disabled={false}
      selection={selection}
      keyboardVisible={props.keyboardVisible ?? false}
      canToggleKeyboard={Boolean(props.onToggleKeyboard)}
      feedback={feedback}
      onKey={onKey}
      onModifier={onModifier}
      onPaste={onPaste}
      onTools={onTools}
      onToggleKeyboard={onToggleKeyboard}
      onSecureAttention={onSecureAttention}
    />
  );
}

/**
 * The terminal's two-row key bar, docked under the remote video. It sends only through the
 * Keyboard tools controller and its admission checks, so it can never send what the sheet
 * could not: view-only sessions, a missing control grant, a lost connection and full screen
 * leave every key disabled and send nothing.
 */
export function DesktopKeyBar(props: DesktopKeyBarProps) {
  // While the sheet is open it owns input and the screen. The bar leaves, so a half-chosen
  // modifier is released and nothing behind the sheet can be pressed or read out.
  if (props.expanded) return null;
  if (!keyboardToolsAdmitted(props.admission)) return <InertKeyBar {...props} />;
  return <ActiveKeyBar key={props.admission.generation} {...props} />;
}

const styles = StyleSheet.create((theme) => ({
  feedback: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    backgroundColor: theme.colors.surface0,
  },
  announce: { position: "absolute", width: 1, height: 1, overflow: "hidden", opacity: 0.01 },
}));
