import { useCallback, useEffect, useMemo, useRef, type ReactNode } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import KeyboardIcon from "lucide-react-native/icons/keyboard";
import KeyboardOffIcon from "lucide-react-native/icons/keyboard-off";

/**
 * The two-row key bar shared by the terminal and Remote Desktop. It draws keys and
 * reports presses; each owner decides what a press sends and which controls exist.
 */
const KEY_BAR_MAX_WIDTH = 880;
const KEY_HOLD_DELAY_MS = 400;
const KEY_REPEAT_INTERVAL_MS = 60;

export interface VirtualKeyButtonProps {
  /** Text drawn on the key; an icon key passes it as children instead. */
  label?: string;
  children?: ReactNode;
  accessibilityLabel: string;
  accessibilityHint?: string;
  testID: string;
  onPress: () => void;
  /**
   * Makes the key repeat while held. Called once the hold starts: it sends the
   * first press and returns what each repeat sends. A held key skips `onPress`.
   */
  onHold?: () => () => void;
  /** A sticky modifier that applies to the next key. */
  selected?: boolean;
  disabled?: boolean;
}

export function VirtualKeyButton({
  label,
  children,
  accessibilityLabel,
  accessibilityHint,
  testID,
  onPress,
  onHold,
  selected,
  disabled = false,
}: VirtualKeyButtonProps) {
  const repeatTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stopRepeat = useCallback(() => {
    if (repeatTimer.current === null) return;
    clearInterval(repeatTimer.current);
    repeatTimer.current = null;
  }, []);
  const startRepeat = useCallback(() => {
    if (!onHold) return;
    stopRepeat();
    repeatTimer.current = setInterval(onHold(), KEY_REPEAT_INTERVAL_MS);
  }, [onHold, stopRepeat]);
  // The release never arrives if the key is disabled or removed mid-hold.
  useEffect(() => {
    if (disabled) stopRepeat();
    return stopRepeat;
  }, [disabled, stopRepeat]);
  const style = useMemo(
    () => [
      styles.keyButton,
      selected && styles.keyButtonActive,
      disabled && styles.keyButtonDisabled,
    ],
    [selected, disabled],
  );
  const textStyle = useMemo(
    () => [styles.keyButtonText, selected && styles.keyButtonTextActive],
    [selected],
  );
  const accessibilityState = useMemo(
    () =>
      selected === undefined && !disabled
        ? undefined
        : { ...(selected === undefined ? {} : { selected }), disabled },
    [selected, disabled],
  );
  return (
    <PressHighlight
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      aria-selected={selected}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      onLongPress={onHold ? startRepeat : undefined}
      delayLongPress={KEY_HOLD_DELAY_MS}
      onPressOut={stopRepeat}
      style={style}
      highlightStyle={styles.keyButtonHovered}
    >
      {label === undefined ? (
        children
      ) : (
        <Text style={textStyle} numberOfLines={1} adjustsFontSizeToFit>
          {label}
        </Text>
      )}
    </PressHighlight>
  );
}

const ThemedKeyboardIcon = withUnistyles(KeyboardIcon, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const ThemedKeyboardOffIcon = withUnistyles(KeyboardOffIcon, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export interface KeyboardToggleKeyProps {
  isKeyboardVisible: boolean;
  onToggle: () => void;
  showLabel: string;
  hideLabel: string;
  testID: string;
  disabled?: boolean;
}

export function KeyboardToggleKey({
  isKeyboardVisible,
  onToggle,
  showLabel,
  hideLabel,
  testID,
  disabled,
}: KeyboardToggleKeyProps) {
  const icon = isKeyboardVisible ? (
    <ThemedKeyboardOffIcon size={16} />
  ) : (
    <ThemedKeyboardIcon size={16} />
  );
  return (
    <VirtualKeyButton
      accessibilityLabel={isKeyboardVisible ? hideLabel : showLabel}
      testID={testID}
      onPress={onToggle}
      disabled={disabled}
    >
      {icon}
    </VirtualKeyButton>
  );
}

export interface VirtualKeyBarProps {
  /** One `VirtualKeyRow` per row. */
  children: ReactNode;
  onRowsLayout?: (event: LayoutChangeEvent) => void;
  testID?: string;
  rowsTestID?: string;
}

export function VirtualKeyBar({ children, onRowsLayout, testID, rowsTestID }: VirtualKeyBarProps) {
  return (
    <View style={styles.keyboardContainer} testID={testID}>
      <View style={styles.keyboardRows} onLayout={onRowsLayout} testID={rowsTestID}>
        {children}
      </View>
    </View>
  );
}

export function VirtualKeyRow({ children }: { children: ReactNode }) {
  return <View style={styles.keyboardRow}>{children}</View>;
}

const styles = StyleSheet.create((theme) => ({
  keyboardContainer: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
  },
  keyboardRows: {
    gap: theme.spacing[1],
    width: "100%",
    maxWidth: KEY_BAR_MAX_WIDTH,
    alignSelf: "center",
  },
  keyboardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  keyButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 34,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[1],
    backgroundColor: theme.colors.surface1,
  },
  keyButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
  keyButtonActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.surface2,
  },
  keyButtonDisabled: {
    opacity: 0.45,
  },
  keyButtonText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  keyButtonTextActive: {
    color: theme.colors.foreground,
  },
}));
