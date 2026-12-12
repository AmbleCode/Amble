import { useMemo } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { ScrollView } from "@/components/ui/scroll-view";

interface ScriptOutputProps {
  scriptName: string;
  output: string;
  expanded: boolean;
  onToggle: () => void;
}

/** The bounded host tail stays available, while a failed row occupies one line at rest. */
export function ScriptOutput({ scriptName, output, expanded, onToggle }: ScriptOutputProps) {
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const lines = output.trimEnd().split(/\r?\n/);
  const summary = lines.findLast((line) => line.trim().length > 0)?.trim() ?? "No output";
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${expanded ? "Hide" : "Show"} retained output for ${scriptName}`}
        accessibilityState={accessibilityState}
        onPress={onToggle}
        style={styles.summaryRow}
        testID={`script-output-toggle-${scriptName}`}
      >
        <Text style={styles.summary} numberOfLines={1}>
          {summary}
        </Text>
        <Text style={styles.toggleLabel}>{expanded ? "Hide output" : "Show output"}</Text>
      </Pressable>
      {expanded ? (
        <ScrollView style={styles.viewport} nestedScrollEnabled>
          <Text selectable testID={`script-output-${scriptName}`} style={styles.output}>
            {output}
          </Text>
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { marginBottom: theme.spacing[2], paddingHorizontal: theme.spacing[3] },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: theme.spacing[8],
  },
  summary: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    flex: 1,
    minWidth: 0,
  },
  toggleLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  viewport: { maxHeight: 160, marginTop: theme.spacing[1] },
  output: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
}));
