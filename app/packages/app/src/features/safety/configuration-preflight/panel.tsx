import { useEffect, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  openConfigurationPreflight,
  type ConfigurationPreflightPort,
  type ConfigurationPreflightResult,
  type ConfigurationSnapshot,
} from "./model";
const labels: Record<string, string> = {
  EXECUTABLE_COMPANION: "Executable companion",
  INSTALL_SCRIPT: "Installation or preparation command",
  COMMAND: "Program command",
  BROAD_PERMISSION: "Broad permission request",
  KNOWN_SECRET: "Known credential pattern (value redacted)",
  DUPLICATE_HOOK: "Duplicate hook registration",
  CONFLICTING_HOOK: "Conflicting hook registration",
  PROVENANCE_CHANGED: "Source, version or reviewed content changed",
  SCAN_INCOMPLETE: "Selected inventory or format coverage is incomplete",
};
export function ConfigurationPreflightSummary({
  result,
}: {
  result: ConfigurationPreflightResult;
}) {
  return (
    <View style={styles.container} testID="configuration-preflight-summary">
      <Text style={styles.heading}>Configuration risk preflight · {result.status}</Text>
      {result.findings.map((row) => (
        <Text key={`${row.code}:${row.file ?? "inventory"}`} style={styles.body}>
          {row.severity}: {labels[row.code] ?? "Static observation"}
          {row.file !== null ? ` · selected file ${row.file + 1}` : ""}
        </Text>
      ))}
      {result.status === "complete" && !result.findings.length && (
        <Text style={styles.body}>
          No listed static patterns found in {result.filesScanned} selected files.
        </Text>
      )}
      {result.diagnostic && <Text style={styles.body}>{result.diagnostic}</Text>}
      <Text style={styles.body}>
        Static observations only. Review and execution keep their existing permissions; plugins run
        as trusted code. Runtime behavior is unverified.
      </Text>
    </View>
  );
}
export function ConfigurationPreflightReview({
  port,
  snapshot,
  active = true,
  selectionKey,
}: {
  port: ConfigurationPreflightPort | null;
  snapshot: ConfigurationSnapshot | null;
  active?: boolean;
  selectionKey?: string;
}) {
  const [model] = useState(openConfigurationPreflight);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  useEffect(() => {
    model.configure({ port, snapshot, active, selectionKey });
    return () => model.configure({ port: null, snapshot: null, active: false });
  }, [model, port, snapshot, active, selectionKey]);
  return (
    <View style={styles.container} testID="configuration-preflight">
      <Button
        size={size}
        variant="outline"
        onPress={model.inspect}
        disabled={!state.active || !state.available || state.busy}
      >
        {state.busy ? "Checking selected configuration…" : "Check configuration risks"}
      </Button>
      {!state.available && (
        <Text style={styles.body}>
          Configuration preflight is unavailable. The existing exact review still applies.
        </Text>
      )}
      {state.result && <ConfigurationPreflightSummary result={state.result} />}
      {state.error && (
        <Text accessibilityRole="alert" style={styles.body}>
          {state.error}
        </Text>
      )}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  heading: { color: theme.colors.foreground, fontSize: theme.fontSize.base, fontWeight: "600" },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
