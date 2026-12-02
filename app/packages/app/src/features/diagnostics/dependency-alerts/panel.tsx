import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import type { DependencyAlert } from "@getpaseo/protocol/dependency-alerts";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  dependencyAlertKey,
  openDependencyAlerts,
  type DependencyAlertsClient,
  type DependencyAlertsModel,
  type DependencyDraftWriter,
} from "./model";

const errors: Record<string, string> = {
  DEPENDENCY_ALERTS_BUSY: "Another alert read is running. Try again when it finishes.",
  DEPENDENCY_ALERTS_DENIED: "Dependency alerts require current Full Access to this project.",
  DEPENDENCY_ALERTS_CLI_MISSING: "Install GitHub CLI on this computer, sign in, then refresh.",
  DEPENDENCY_ALERTS_SIGN_IN_REQUIRED: "Sign in through this computer’s GitHub CLI, then refresh.",
  DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
    "GitHub could not provide alerts. Check repository security access and whether Dependabot alerts are enabled, then refresh.",
  DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
    "This view supports repositories with a github.com origin remote.",
  DEPENDENCY_ALERTS_SCOPE_CHANGED:
    "The repository, alert or conversation changed. Your draft is retained. Check the source and destination before trying again.",
  DEPENDENCY_ALERTS_INVALID_RESPONSE:
    "GitHub returned an unsupported or oversized alert response. Refresh to try again.",
  DEPENDENCY_ALERTS_UNAVAILABLE:
    "Alerts are unavailable. Check this computer’s connection and GitHub CLI, then refresh.",
};
export interface DependencyAlertsPanelProps {
  client: DependencyAlertsClient | null;
  workspaceId: string;
  cwd: string;
  active: boolean;
  supported: boolean;
  createDraftWriter(): DependencyDraftWriter;
}
export function DependencyAlertsPanel(props: DependencyAlertsPanelProps) {
  return (
    <OpenDependencyAlertsPanel key={JSON.stringify([props.workspaceId, props.cwd])} {...props} />
  );
}
function OpenDependencyAlertsPanel({
  client,
  workspaceId,
  cwd,
  active,
  supported,
  createDraftWriter,
}: DependencyAlertsPanelProps) {
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const [model] = useState(() => openDependencyAlerts(workspaceId, cwd));
  useLayoutEffect(() => {
    model.configure(client, active && supported);
  }, [model, client, active, supported]);
  useLayoutEffect(() => () => model.close(), [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const prepare = useCallback(() => {
    void model.prepare();
  }, [model]);
  const apply = useCallback(() => {
    void model.apply(createDraftWriter);
  }, [model, createDraftWriter]);
  const clear = useCallback(() => model.edit(""), [model]);
  const selected = state.selectedAlert;
  const blocked = !active || !client || state.busy;
  return (
    <ScrollView contentContainerStyle={styles.content} testID="dependency-alerts">
      <View style={styles.heading}>
        <Text style={styles.title}>Dependency alerts</Text>
        <Button
          size={size}
          variant="outline"
          disabled={!active || !supported || !client || state.busy}
          onPress={refresh}
          testID="dependency-alerts-refresh"
        >
          {state.busy ? "Reading alerts…" : "Refresh alerts"}
        </Button>
      </View>
      <Text style={styles.muted}>
        GitHub Dependabot alerts for this repository. Project impact requires investigation.
      </Text>
      {!supported ? (
        <Text style={styles.muted}>Update Amble on this computer to read dependency alerts.</Text>
      ) : null}
      {supported && !client ? (
        <Text style={styles.muted}>Connect to this computer to read alerts.</Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.muted}>
          {errors[state.error] ?? errors.DEPENDENCY_ALERTS_UNAVAILABLE} {state.error}
        </Text>
      ) : null}
      <AlertSnapshot state={state} model={model} blocked={blocked} size={size} />
      {selected ? (
        <AlertDetail
          selected={selected}
          state={state}
          model={model}
          blocked={blocked}
          size={size}
          prepare={prepare}
          apply={apply}
          clear={clear}
        />
      ) : null}
      {state.notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {state.notice}
        </Text>
      ) : null}
    </ScrollView>
  );
}
type State = ReturnType<DependencyAlertsModel["getState"]>;
function AlertSnapshot({
  state,
  model,
  blocked,
  size,
}: {
  state: State;
  model: DependencyAlertsModel;
  blocked: boolean;
  size: "sm" | "md";
}) {
  const options = useMemo(
    () =>
      ["all", "critical", "high", "medium", "low", "unknown"].map((value) => ({
        id: value,
        value,
        label: value === "all" ? "All severities" : value[0]!.toUpperCase() + value.slice(1),
      })),
    [],
  );
  const selectedDisplay = useMemo(
    () => ({
      label: options.find((item) => item.value === state.severity)?.label ?? "All severities",
    }),
    [options, state.severity],
  );
  const visible =
    state.snapshot?.alerts.filter(
      (item) => state.severity === "all" || item.severity === state.severity,
    ) ?? [];
  if (!state.snapshot)
    return !state.busy && !state.error ? (
      <Text style={styles.muted}>
        Refresh to read alerts using this computer’s existing GitHub CLI sign-in.
      </Text>
    ) : null;
  return (
    <>
      <Text selectable style={styles.muted}>
        {state.snapshot.repository} · Read {new Date(state.snapshot.fetchedAt).toLocaleString()}
      </Text>
      {state.snapshot.limited ? (
        <Text style={styles.muted}>
          Showing 50 of the most recently updated alerts. This is a partial list.
        </Text>
      ) : null}
      <SelectField
        label="Severity"
        placeholder="Choose severity"
        emptyText="No severities available."
        value={state.severity}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={model.filter}
        size={size}
        disabled={state.busy}
      />
      {!visible.length ? (
        <Text style={styles.muted}>
          {state.snapshot.alerts.length
            ? "No alerts match this filter."
            : "GitHub reported no open alerts at this read. This is not a security assessment."}
        </Text>
      ) : null}
      {visible.map((alert) => (
        <AlertRow
          key={alert.number}
          alert={alert}
          selected={state.selected === alert.number}
          disabled={blocked}
          onSelect={model.select}
        />
      ))}
    </>
  );
}
function AlertDetail({
  selected,
  state,
  model,
  blocked,
  size,
  prepare,
  apply,
  clear,
}: {
  selected: DependencyAlert;
  state: State;
  model: DependencyAlertsModel;
  blocked: boolean;
  size: "sm" | "md";
  prepare(): void;
  apply(): void;
  clear(): void;
}) {
  const fresh =
    state.snapshot?.repository === state.selectedRepository &&
    state.snapshot.alerts.some(
      (alert) =>
        alert.number === selected.number &&
        alert.state === "open" &&
        dependencyAlertKey(state.selectedRepository, alert) ===
          dependencyAlertKey(state.selectedRepository, selected),
    );
  return (
    <View style={styles.detail}>
      <Text style={styles.title}>
        #{selected.number} · {selected.package}
      </Text>
      <Text style={styles.muted}>
        {state.selectedRepository}
        {fresh ? "" : " · Previous read; refresh before use."}
      </Text>
      <Text selectable style={styles.body}>
        {selected.summary}
      </Text>
      <Text selectable style={styles.muted}>
        {selected.ecosystem} · {selected.manifest} · {selected.scope} dependency
      </Text>
      <Text selectable style={styles.muted}>
        {selected.advisory} · Affected: {selected.vulnerableRange}
      </Text>
      <Text style={styles.muted}>
        {selected.patchedVersion
          ? `First patched version: ${selected.patchedVersion}`
          : "No patched version reported."}{" "}
        · GitHub status: {selected.state}
      </Text>
      <Button
        size={size}
        variant="outline"
        onPress={prepare}
        disabled={blocked || !!state.draft || selected.state !== "open"}
      >
        Prepare repair draft
      </Button>
      {state.draft ? (
        <View style={styles.detail}>
          <Field label="Repair draft">
            <FormTextInput
              multiline
              initialValue={state.draft}
              resetKey={state.draftVersion}
              maxLength={16000}
              onChangeText={model.edit}
              editable={!blocked}
              style={styles.editor}
              accessibilityLabel="Dependency repair draft"
            />
          </Field>
          <Text style={styles.muted}>
            Review and edit, then add to your conversation. Sending remains explicit.
          </Text>
          <View style={styles.heading}>
            <Button size={size} disabled={blocked} onPress={apply}>
              Add to conversation draft
            </Button>
            <Button size={size} variant="ghost" disabled={state.busy} onPress={clear}>
              Clear repair draft
            </Button>
          </View>
        </View>
      ) : null}
    </View>
  );
}
function AlertRow({
  alert,
  selected,
  disabled,
  onSelect,
}: {
  alert: DependencyAlert;
  selected: boolean;
  disabled: boolean;
  onSelect(number: number): void;
}) {
  const select = useCallback(() => onSelect(alert.number), [onSelect, alert.number]);
  const accessibilityState = useMemo(() => ({ selected, disabled }), [selected, disabled]);
  const rowStyle = useMemo(() => [styles.row, selected && styles.selected], [selected]);
  return (
    <PressHighlight
      onPress={select}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Alert ${alert.number}: ${alert.package}, ${alert.severity}`}
      accessibilityState={accessibilityState}
      style={rowStyle}
    >
      <Text style={styles.body}>
        {alert.package} · {alert.severity}
      </Text>
      <Text style={styles.muted} numberOfLines={2}>
        {alert.summary}
      </Text>
    </PressHighlight>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  heading: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.content,
    fontWeight: theme.fontWeight.semibold,
  },
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  row: {
    padding: theme.spacing[3],
    gap: theme.spacing[1],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
  },
  selected: { backgroundColor: theme.colors.surface2 },
  detail: { gap: theme.spacing[3], paddingTop: theme.spacing[2] },
  editor: { minHeight: 240, textAlignVertical: "top" },
}));
