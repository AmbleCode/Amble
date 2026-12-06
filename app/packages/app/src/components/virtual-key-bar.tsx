import { useCallback, useMemo, type ReactNode } from "react";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
  type PressableStateCallbackType,
} from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Keyboard as KeyboardIcon, KeyboardOff as KeyboardOffIcon } from "lucide-react-native";

/**
 * The two-row key bar shared by the terminal and Remote Desktop. It draws keys and
 * reports presses; each owner decides what a press sends and which controls exist.
 */
const KEY_BAR_MAX_WIDTH = 880;

export interface VirtualKeyButtonProps {
  label: ReactNode;
  accessibilityLabel: string;
  accessibilityHint?: string;
  testID: string;
  onPress: () => void;
  /** A sticky modifier that applies to the next key. */
  selected?: boolean;
  disabled?: boolean;
}

export function VirtualKeyButton({
  label,
  accessibilityLabel,
  accessibilityHint,
  testID,
  onPress,
  selected,
  disabled = false,
}: VirtualKeyButtonProps) {
  const pressableStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.keyButton,
      selected && styles.keyButtonActive,
      disabled && styles.keyButtonDisabled,
      (Boolean(hovered) || pressed) && !disabled && styles.keyButtonHovered,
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
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      disabled={disabled}
      testID={testID}
      onPress={onPress}
      style={pressableStyle}
    >
      {typeof label === "string" ? <Text style={textStyle}>{label}</Text> : label}
    </Pressable>
  );
}

export interface KeyboardToggleKeyProps {
  isKeyboardVisible: boolean;
  iconColor: string;
  onToggle: () => void;
  showLabel: string;
  hideLabel: string;
  testID: string;
  disabled?: boolean;
}

export function KeyboardToggleKey({
  isKeyboardVisible,
  iconColor,
  onToggle,
  showLabel,
  hideLabel,
  testID,
  disabled,
}: KeyboardToggleKeyProps) {
  const Icon = isKeyboardVisible ? KeyboardOffIcon : KeyboardIcon;
  const icon = useMemo(() => <Icon color={iconColor} size={16} />, [Icon, iconColor]);
  return (
    <VirtualKeyButton
      label={icon}
      accessibilityLabel={isKeyboardVisible ? hideLabel : showLabel}
      testID={testID}
      onPress={onToggle}
      disabled={disabled}
    />
  );
}

export interface VirtualKeyBarProps<Control> {
  rows: readonly (readonly Control[])[];
  getControlId: (control: Control) => string;
  renderControl: (control: Control) => ReactNode;
  onRowsLayout?: (event: LayoutChangeEvent) => void;
  testID?: string;
  rowsTestID?: string;
}

export function VirtualKeyBar<Control>({
  rows,
  getControlId,
  renderControl,
  onRowsLayout,
  testID,
  rowsTestID,
}: VirtualKeyBarProps<Control>) {
  return (
    <View style={styles.keyboardContainer} testID={testID}>
      <View style={styles.keyboardRows} onLayout={onRowsLayout} testID={rowsTestID}>
        {rows.map((row) => (
          <View key={row.map(getControlId).join(":")} style={styles.keyboardRow}>
            {row.map(renderControl)}
          </View>
        ))}
      </View>
    </View>
  );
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
