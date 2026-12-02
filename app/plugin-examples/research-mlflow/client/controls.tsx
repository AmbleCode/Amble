import { useCallback, useMemo } from "react";
import type { PluginTheme } from "@amble/plugin";
import { Pressable, Text } from "react-native";

export function useStyles(theme: PluginTheme, compact = false) {
  return useMemo(() => {
    const text = { color: theme.colors.foreground };
    return {
      text,
      detail: { color: theme.colors.foregroundMuted },
      title: { ...text, fontSize: 20, fontWeight: "500" as const },
      heading: { ...text, fontSize: 16, fontWeight: "500" as const },
      input: {
        ...text,
        padding: 12,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: 8,
        minHeight: 44,
      },
      button: {
        padding: 12,
        borderRadius: 8,
        backgroundColor: theme.colors.surface2,
        minHeight: 44,
        justifyContent: "center" as const,
      },
      primary: { backgroundColor: theme.colors.accent },
      primaryText: { color: theme.colors.accentForeground },
      selected: { borderWidth: 1, borderColor: theme.colors.accent },
      disabled: { opacity: 0.6 },
      error: { color: theme.colors.statusDanger },
      group: { gap: 8 },
      row: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 },
      screen: { flex: 1, backgroundColor: theme.colors.surface0 },
      content: { padding: compact ? 16 : 24, gap: 12 },
      cell: { ...text, flexShrink: 1 },
    };
  }, [theme, compact]);
}
export type Styles = ReturnType<typeof useStyles>;

export function Action({
  label,
  onPress,
  disabled = false,
  styles,
  primary = false,
  value,
  accessibilityLabel,
}: {
  label: string;
  onPress(value?: string): void;
  disabled?: boolean;
  styles: Styles;
  primary?: boolean;
  value?: string;
  accessibilityLabel?: string;
}) {
  const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
  const style = useMemo(
    () => [styles.button, primary ? styles.primary : null, disabled ? styles.disabled : null],
    [styles, primary, disabled],
  );
  const press = useCallback(() => onPress(value), [onPress, value]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={press}
      style={style}
    >
      <Text style={primary ? styles.primaryText : styles.text}>{label}</Text>
    </Pressable>
  );
}

export function Choice({
  id,
  name,
  detail,
  selected,
  disabled,
  onChoose,
  styles,
  checkbox = false,
}: {
  id: string;
  name: string;
  detail?: string;
  selected: boolean;
  disabled: boolean;
  onChoose(id: string, name: string): void;
  styles: Styles;
  checkbox?: boolean;
}) {
  const press = useCallback(() => onChoose(id, name), [onChoose, id, name]);
  const accessibilityState = useMemo(
    () => (checkbox ? { checked: selected, disabled } : { selected, disabled }),
    [checkbox, selected, disabled],
  );
  const style = useMemo(
    () => [styles.button, selected ? styles.selected : null],
    [styles, selected],
  );
  const label = checkbox ? `Compare ${name}` : `Open experiment ${name}`;
  return (
    <Pressable
      accessibilityRole={checkbox ? "checkbox" : "button"}
      accessibilityLabel={label}
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={press}
      style={style}
    >
      <Text style={styles.text}>
        {checkbox && selected ? "Selected: " : ""}
        {name}
      </Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </Pressable>
  );
}
