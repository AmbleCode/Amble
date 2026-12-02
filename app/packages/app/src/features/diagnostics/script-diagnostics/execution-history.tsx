import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { WorkspaceScriptExecutionSummary } from "@getpaseo/protocol/messages";
import { Button } from "@/components/ui/button";
import { ScrollView } from "@/components/ui/scroll-view";

function ExecutionHistoryRow({
  execution,
  selected,
  onSelect,
}: {
  execution: WorkspaceScriptExecutionSummary;
  selected: boolean;
  onSelect: (executionId: string) => void;
}) {
  const select = useCallback(
    () => onSelect(execution.executionId),
    [execution.executionId, onSelect],
  );
  const ended = execution.endedAt ? new Date(execution.endedAt).toLocaleString() : "Running";
  const outcome = execution.exitCode === null ? execution.lifecycle : `Exit ${execution.exitCode}`;
  return (
    <Button
      variant="ghost"
      size="sm"
      onPress={select}
      disabled={selected}
      accessibilityLabel={`${selected ? "Current execution" : "Open execution"}, ${ended}, ${outcome}`}
      testID={`script-execution-history-${execution.executionId}`}
    >
      {ended} · {outcome}
    </Button>
  );
}

/** Bounded host history is navigation only; selecting a run cannot replace current detail. */
export function ScriptExecutionHistory({
  executions,
  selectedExecutionId,
  onSelect,
}: {
  executions: readonly WorkspaceScriptExecutionSummary[];
  selectedExecutionId: string;
  onSelect: (executionId: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((current) => !current), []);
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <View style={styles.container} testID="script-execution-history">
      <Button
        variant="outline"
        size="sm"
        onPress={toggle}
        accessibilityState={accessibilityState}
        testID="script-execution-history-toggle"
      >
        Recent runs ({executions.length})
      </Button>
      {expanded ? (
        <ScrollView style={styles.list}>
          {executions.length ? (
            executions.map((execution) => (
              <ExecutionHistoryRow
                key={execution.executionId}
                execution={execution}
                selected={execution.executionId === selectedExecutionId}
                onSelect={onSelect}
              />
            ))
          ) : (
            <Text style={styles.empty}>No other runs are retained.</Text>
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    gap: theme.spacing[2],
  },
  list: { maxHeight: 160 },
  empty: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
