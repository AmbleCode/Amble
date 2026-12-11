import { useCallback, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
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
  const { t } = useTranslation();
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
        <Text style={styles.title}>{t("dependencyAlerts.title")}</Text>
        <Button
          size={size}
          variant="outline"
          disabled={!active || !supported || !client || state.busy}
          onPress={refresh}
          testID="dependency-alerts-refresh"
        >
          {state.busy ? t("dependencyAlerts.reading") : t("dependencyAlerts.refresh")}
        </Button>
      </View>
      <Text style={styles.muted}>{t("dependencyAlerts.subtitle")}</Text>
      {!supported ? <Text style={styles.muted}>{t("dependencyAlerts.updateHost")}</Text> : null}
      {supported && !client ? (
        <Text style={styles.muted}>{t("dependencyAlerts.connect")}</Text>
      ) : null}
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(`dependencyAlerts.errors.${state.error}`)} ({state.error})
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
          {t(`dependencyAlerts.notice.${state.notice}`)}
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
  const { t } = useTranslation();
  const options = useMemo(
    () =>
      ["all", "critical", "high", "medium", "low", "unknown"].map((value) => ({
        id: value,
        value,
        label: t(`dependencyAlerts.severity.${value}`),
      })),
    [t],
  );
  const selectedDisplay = useMemo(
    () => ({
      label:
        options.find((item) => item.value === state.severity)?.label ??
        t("dependencyAlerts.severity.all"),
    }),
    [options, state.severity, t],
  );
  const visible =
    state.snapshot?.alerts.filter(
      (item) => state.severity === "all" || item.severity === state.severity,
    ) ?? [];
  if (!state.snapshot)
    return !state.busy && !state.error ? (
      <Text style={styles.muted}>{t("dependencyAlerts.initial")}</Text>
    ) : null;
  return (
    <>
      <Text selectable style={styles.muted}>
        {t("dependencyAlerts.readAt", {
          repository: state.snapshot.repository,
          time: new Date(state.snapshot.fetchedAt).toLocaleString(),
        })}
      </Text>
      {state.snapshot.limited ? (
        <Text style={styles.muted}>{t("dependencyAlerts.partial")}</Text>
      ) : null}
      <SelectField
        label={t("dependencyAlerts.severityLabel")}
        placeholder={t("dependencyAlerts.chooseSeverity")}
        emptyText={t("dependencyAlerts.noSeverities")}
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
            ? t("dependencyAlerts.noMatch")
            : t("dependencyAlerts.noOpen")}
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
  const { t } = useTranslation();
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
        {fresh ? "" : ` · ${t("dependencyAlerts.previousRead")}`}
      </Text>
      <Text selectable style={styles.body}>
        {selected.summary}
      </Text>
      <Text selectable style={styles.muted}>
        {selected.ecosystem} · {selected.manifest} · {t(`dependencyAlerts.scope.${selected.scope}`)}
      </Text>
      <Text selectable style={styles.muted}>
        {selected.advisory} · {t("dependencyAlerts.affected", { range: selected.vulnerableRange })}
      </Text>
      <Text style={styles.muted}>
        {selected.patchedVersion
          ? t("dependencyAlerts.firstPatched", { version: selected.patchedVersion })
          : t("dependencyAlerts.noPatched")}{" "}
        · {t("dependencyAlerts.githubStatus", { state: selected.state })}
      </Text>
      <Button
        size={size}
        variant="outline"
        onPress={prepare}
        disabled={blocked || !!state.draft || selected.state !== "open"}
      >
        {t("dependencyAlerts.prepare")}
      </Button>
      {state.draft ? (
        <View style={styles.detail}>
          <Field label={t("dependencyAlerts.draftField")}>
            <FormTextInput
              multiline
              initialValue={state.draft}
              resetKey={state.draftVersion}
              maxLength={16000}
              onChangeText={model.edit}
              editable={!blocked}
              style={styles.editor}
              accessibilityLabel={t("dependencyAlerts.draftAccessibility")}
            />
          </Field>
          <Text style={styles.muted}>{t("dependencyAlerts.draftHint")}</Text>
          <View style={styles.heading}>
            <Button size={size} disabled={blocked} onPress={apply}>
              {t("dependencyAlerts.add")}
            </Button>
            <Button size={size} variant="ghost" disabled={state.busy} onPress={clear}>
              {t("dependencyAlerts.clear")}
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
  const { t } = useTranslation();
  const severity = t(`dependencyAlerts.severity.${alert.severity}`);
  const select = useCallback(() => onSelect(alert.number), [onSelect, alert.number]);
  const accessibilityState = useMemo(() => ({ selected, disabled }), [selected, disabled]);
  const rowStyle = useMemo(() => [styles.row, selected && styles.selected], [selected]);
  return (
    <PressHighlight
      onPress={select}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t("dependencyAlerts.rowLabel", {
        number: alert.number,
        package: alert.package,
        severity,
      })}
      accessibilityState={accessibilityState}
      style={rowStyle}
    >
      <Text style={styles.body}>
        {alert.package} · {severity}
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
