import { useMemo, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { TEST_WORKFLOWS } from "./catalog";
import type { TestTelemetryModel } from "./model";
import { MANUAL_OUTCOMES, TEST_CASES } from "./schema";

const workflows = TEST_WORKFLOWS.map((item) => ({
  id: item.id,
  value: item.id,
  label: `${item.id}: ${item.label}`,
}));
const cases = TEST_CASES.map((value) => ({ id: value, value, label: value.replaceAll("-", " ") }));
const outcomes = MANUAL_OUTCOMES.map((value) => ({
  id: value,
  value,
  label: value.replaceAll("-", " "),
}));

export function TestTelemetryPanel({
  visible,
  onClose,
  model,
}: {
  visible: boolean;
  onClose(): void;
  model: TestTelemetryModel;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const recording = state.capture.status === "recording";
  const hasSession = state.capture.status === "recording" || state.capture.status === "stopped";
  const feature = workflows.find((item) => item.value === state.feature)!;
  const currentCase = cases.find((item) => item.value === state.case)!;
  const outcome = outcomes.find((item) => item.value === state.outcome) ?? null;
  const loss =
    state.capture.dropped +
    state.capture.invalid +
    state.capture.clockFaults +
    state.capture.observerFaults;
  const trailing = useMemo(
    () => (
      <StatusBadge
        label={recording ? "Recording" : hasSession ? "Stopped" : "Off"}
        variant={recording ? "warning" : "muted"}
      />
    ),
    [recording, hasSession],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={{ title: "Local test session" }}
      testID="test-telemetry-panel"
    >
      <View style={styles.content}>
        <SettingsSection title="Capture on this device" trailing={trailing}>
          <Text style={styles.note}>
            Local only. No prompts, files or support logs. Capture stops after 20 minutes.
          </Text>
          <View style={styles.actions}>
            {recording ? (
              <Button size={size} variant="outline" onPress={model.stop}>
                Stop capture
              </Button>
            ) : (
              <Button size={size} variant="default" onPress={model.start}>
                {hasSession ? "Start new session" : "Start capture"}
              </Button>
            )}
            <Button
              size={size}
              variant="outline"
              disabled={!hasSession || state.exporting}
              loading={state.exporting}
              onPress={() => {
                void model.exportReport();
              }}
            >
              Export snapshot
            </Button>
            <Button size={size} variant="outline" disabled={!hasSession} onPress={model.clear}>
              Clear session
            </Button>
          </View>
          {hasSession ? (
            <Text style={styles.note}>
              {state.capture.manual} manual{" "}
              {state.capture.manual === 1 ? "observation" : "observations"} ·{" "}
              {state.capture.automatic} automatic{" "}
              {state.capture.automatic === 1 ? "event" : "events"}
              {loss
                ? ` · Incomplete: ${state.capture.dropped} dropped, ${state.capture.invalid} rejected, ${state.capture.clockFaults + state.capture.observerFaults} observer faults`
                : ""}
            </Text>
          ) : (
            <Text style={styles.note}>
              Start capture to record observations or export a session.
            </Text>
          )}
          {state.capture.stopReason === "time-limit" ? (
            <Text style={styles.note}>Time limit reached. The session is retained for export.</Text>
          ) : null}
          {state.capture.stopReason === "observer-failed" ? (
            <Text style={styles.error} accessibilityRole="alert">
              TEST_TELEMETRY_UNAVAILABLE: Capture could not start. Try a new session.
            </Text>
          ) : null}
          {hasSession && !recording ? (
            <Text style={styles.note}>Starting a new session replaces these observations.</Text>
          ) : null}
          <Text style={styles.note}>
            Automatic events describe diagnostics collection, navigation and visible JS frame gaps.
            They do not verify feature behavior or native frame presentation.
          </Text>
        </SettingsSection>
        <SettingsSection title="Manual case observation">
          <SelectField
            label="Workflow"
            value={state.feature}
            selectedDisplay={feature}
            options={workflows}
            onChange={model.selectFeature}
            placeholder="Choose a workflow"
            emptyText="No matching workflow"
            searchable
            size={size}
          />
          <SelectField
            label="Case"
            value={state.case}
            selectedDisplay={currentCase}
            options={cases}
            onChange={model.selectCase}
            placeholder="Choose a case"
            emptyText="No cases"
            size={size}
          />
          <SelectField
            label="Your outcome"
            value={state.outcome}
            selectedDisplay={outcome}
            options={outcomes}
            onChange={model.selectOutcome}
            placeholder="Choose an outcome"
            emptyText="No outcomes"
            size={size}
          />
          <Button
            size={size}
            variant={recording ? "default" : "outline"}
            disabled={!recording}
            onPress={model.recordManual}
          >
            Record manual observation
          </Button>
          {!recording ? (
            <Text style={styles.note}>Start capture before recording a case.</Text>
          ) : null}
          <Text style={styles.note}>
            Your judgment is stored separately from automatic events. Keep device evidence with the
            exported session and observation number.
          </Text>
        </SettingsSection>
        {state.error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {state.error}
          </Text>
        ) : null}
        {state.message ? (
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {state.message}
          </Text>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
