import { useMemo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { markedSegments, type MarkRange } from "./marked-segments";

/**
 * Selectable text with find marks. Every match is tinted; the selected one is also
 * underlined, so the position never depends on color alone. Without marks it renders a
 * plain selectable Text.
 */
export function ReaderMarkedText({
  text,
  marks,
  style,
  accessibilityRole,
  accessibilityLabel,
}: {
  text: string;
  marks?: readonly MarkRange[];
  style?: StyleProp<TextStyle>;
  accessibilityRole?: "header";
  accessibilityLabel?: string;
}) {
  const segments = useMemo(
    () => (marks && marks.length ? markedSegments(text, marks) : null),
    [text, marks],
  );
  if (!segments)
    return (
      <Text
        selectable
        accessibilityRole={accessibilityRole}
        accessibilityLabel={accessibilityLabel}
        style={style}
      >
        {text}
      </Text>
    );
  return (
    <Text
      selectable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      style={style}
    >
      {segments.map((segment) => {
        if (!segment.marked) return <Text key={segment.start}>{segment.text}</Text>;
        return (
          <Text key={segment.start} style={segment.current ? styles.current : styles.mark}>
            {segment.text}
          </Text>
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  mark: { backgroundColor: theme.colors.surface3, color: theme.colors.foreground },
  current: {
    backgroundColor: theme.colors.surface3,
    color: theme.colors.foreground,
    textDecorationLine: "underline",
  },
}));
