import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  BotResponsibility,
  BotResponsibilityControl,
} from "@getpaseo/protocol/bot-responsibilities";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import X from "lucide-react-native/icons/x";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import { withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/ui/status-badge";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { TaskStatus, taskGroup, taskGroups, taskGroupLabels } from "./task-status";
import { Button } from "@/components/ui/button";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  emptyResponsibilityForm,
  responsibilitySelectionKey,
  type ResponsibilitySelection,
} from "./draft";
import { ResponsibilityForm, ResponsibilityInput } from "./form";
import type { ResponsibilityModel, ResponsibilityPorts, ResponsibilityState } from "./model";
import { useResponsibilityModel } from "./use-model";
import { styles } from "./styles";

export interface BotsResponsibilitiesPanelProps {
  target: ResponsibilitySelection | null;
  labels: { computer: string; conversation: string; bot?: string };
  ports: ResponsibilityPorts;
  online: boolean;
  supported: boolean;
  sourcesSupported: boolean;
  sourceRulesSupported?: boolean;
  /** COMPAT(botRunTarget): offer this computer or Amble Cloud only when the host can run it. */
  runOnSupported?: boolean;
  active?: boolean;
  /** Read-only task projection; execution and editing remain in the full panel. */
  summary?: boolean;
  onManageTasks?(): void;
  onClose(): void;
}

/** Composition only: transports, current authority, exact Stop and navigation remain injected. */
export function BotsResponsibilitiesPanel(props: BotsResponsibilitiesPanelProps) {
  const { t } = useTranslation();
  const parentActive = useRetainedPanelActive();
  const compact = useIsCompactFormFactor();
  const visible = (props.active ?? true) && parentActive;
  return (
    <View
      style={[styles.root, !visible && !props.summary && styles.hidden]}
      pointerEvents={visible ? "auto" : "none"}
      testID="bot-responsibilities-panel"
    >
      {!props.summary && (
        <View style={styles.header}>
          <View style={styles.column}>
            <Text style={styles.heading}>
              {t("Tasks")}
              {props.labels.bot ? ` · ${props.labels.bot}` : ""}
            </Text>
            <Text style={styles.muted} numberOfLines={1}>
              {props.labels.conversation}
            </Text>
          </View>
          <ToolbarButton
            compact={compact}
            label={t("Close")}
            disabled={!visible}
            onPress={props.onClose}
          >
            <ThemedClose uniProps={toolbarIconProps} />
          </ToolbarButton>
        </View>
      )}
      {!props.target ? (
        <Text style={styles.muted}>
          {t("Choose an existing Bots conversation to manage responsibilities")}
        </Text>
      ) : (
        <ResponsibilityContent
          key={responsibilitySelectionKey(props.target)}
          {...props}
          target={props.target}
          visible={visible}
        />
      )}
    </View>
  );
}

function ResponsibilityContent({
  target,
  ports,
  labels,
  online,
  supported,
  sourcesSupported,
  sourceRulesSupported,
  runOnSupported = false,
  visible,
  summary,
  onManageTasks,
}: BotsResponsibilitiesPanelProps & { target: ResponsibilitySelection; visible: boolean }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const authorized = ports.isCurrent();
  const active = visible && online && supported && authorized;
  const { model, state } = useResponsibilityModel(target, ports, active);
  const [showEditor, setShowEditor] = useState<boolean | null>(null);
  const hasNewDraft = JSON.stringify(state.form) !== JSON.stringify(emptyResponsibilityForm());
  const editorOpen =
    !!state.editor &&
    (state.editor !== "new" || (showEditor ?? (!state.controls.length || hasNewDraft)));
  const disabled = !active || !state.ready || !state.controlsReady || state.busy || !!state.pending;
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const newResponsibility = useCallback(() => {
    if (editorOpen && state.editor === "new") setShowEditor(false);
    else {
      model.newResponsibility();
      setShowEditor(true);
    }
  }, [model, editorOpen, state.editor]);
  const open = useCallback(() => {
    void model.openConversation();
  }, [model]);
  const connections = useCallback(() => model.openConnections(), [model]);
  const schedules = useCallback(() => model.openSchedules(), [model]);
  const retryDraft = useCallback(() => {
    void model.retryDraft();
  }, [model]);
  const view: ResponsibilityRenderState = { t, model, state, active, disabled, size };
  if (summary)
    return (
      <ResponsibilitySummary
        {...view}
        labels={labels}
        online={online}
        supported={supported}
        authorized={authorized}
        refresh={refresh}
        onManageTasks={onManageTasks}
      />
    );
  return (
    <View style={styles.section}>
      {renderResponsibilityAvailability({
        ...view,
        labels,
        target,
        online,
        supported,
        visible,
        authorized,
      })}
      {renderResponsibilityActions({
        ...view,
        ports,
        refresh,
        open,
        connections,
        schedules,
        newResponsibility,
        editorOpen,
      })}
      {renderResponsibilityDraftFeedback({ ...view, retryDraft })}
      <View style={!editorOpen ? styles.hidden : undefined}>
        {renderResponsibilityEditor({
          ...view,
          sourcesSupported,
          sourceRulesSupported,
          runOnSupported,
        })}
      </View>
      {renderResponsibilityDirectory({ ...view, ports, labels })}
      {renderResponsibilityFollowup({ ...view, labels })}
    </View>
  );
}

interface ResponsibilityRenderState {
  t: ReturnType<typeof useTranslation>["t"];
  model: ResponsibilityModel;
  state: ResponsibilityState;
  active: boolean;
  disabled: boolean;
  size: "sm" | "md";
}

const ThemedRefresh = withUnistyles(RefreshCw);
const ThemedMore = withUnistyles(MoreHorizontal);
const ThemedClose = withUnistyles(X);
const ThemedSpinner = withUnistyles(LoadingSpinner);
const spinnerProps = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const toolbarIconProps = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.sm,
});

function RefreshTasks({
  disabled,
  busy,
  refresh,
}: {
  disabled: boolean;
  busy: boolean;
  refresh(): void;
}) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  return (
    <ToolbarButton
      compact={compact}
      label={t("Refresh tasks")}
      tooltip={t(busy ? "Refreshing tasks…" : "Refresh tasks")}
      disabled={disabled}
      onPress={refresh}
    >
      {busy ? (
        <ThemedSpinner uniProps={spinnerProps} />
      ) : (
        <ThemedRefresh uniProps={toolbarIconProps} />
      )}
    </ToolbarButton>
  );
}

function ResponsibilitySummary({
  t,
  state,
  active,
  size,
  labels,
  online,
  supported,
  authorized,
  refresh,
  onManageTasks,
}: ResponsibilityRenderState & {
  labels: BotsResponsibilitiesPanelProps["labels"];
  online: boolean;
  supported: boolean;
  authorized: boolean;
  refresh(): void;
  onManageTasks?(): void;
}) {
  const notice = taskSummaryNotice(t, online, supported, authorized, state);
  const ready = active && state.ready && state.controlsReady && !state.error;
  const empty = ready && !state.controls.length;
  const ordered = taskGroups.flatMap((group) =>
    state.controls.filter(
      (control) =>
        taskGroup(
          control,
          state.records.find((r) => r.id === control.id),
        ) === group,
    ),
  );
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <View style={styles.column}>
          <Text style={styles.muted} numberOfLines={1}>
            {labels.computer}
          </Text>
          <Text style={styles.muted} numberOfLines={1}>
            {labels.conversation}
          </Text>
        </View>
        <RefreshTasks
          disabled={!active || state.busy || state.inspecting}
          busy={state.busy || state.inspecting}
          refresh={refresh}
        />
      </View>
      {!!notice && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {notice}
        </Text>
      )}
      {!!state.error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error}
        </Text>
      )}
      {ready && !!state.controls.length && (
        <View style={styles.row}>
          {taskGroups.map((group) => {
            const count = ordered.filter(
              (c) =>
                taskGroup(
                  c,
                  state.records.find((r) => r.id === c.id),
                ) === group,
            ).length;
            return count ? (
              <StatusBadge
                key={group}
                label={`${t(taskGroupLabels[group])} · ${count}`}
                variant={group === "attention" ? "warning" : "muted"}
              />
            ) : null;
          })}
        </View>
      )}
      {empty && (
        <View style={styles.empty}>
          <Text style={styles.title}>{t("Give this bot a task")}</Text>
          <Text style={styles.muted}>{t("Choose an outcome and when to check in.")}</Text>
        </View>
      )}
      {ready &&
        ordered.slice(0, 4).map((control) => {
          const record = state.records.find((entry) => entry.id === control.id);
          return (
            <View key={control.id} style={styles.summaryRow}>
              <Text style={styles.text} numberOfLines={1}>
                {record?.name || t("Task details unavailable")}
              </Text>
              <TaskStatus status={control.status} />
              {!!record?.progress && (
                <Text style={styles.muted} numberOfLines={2}>
                  {record.progress}
                </Text>
              )}
            </View>
          );
        })}
      {ready && ordered.length > 4 && (
        <Text style={styles.muted}>{t("{{count}} more tasks", { count: ordered.length - 4 })}</Text>
      )}
      {onManageTasks && (
        <View style={styles.footer}>
          <Button size={size} variant="secondary" disabled={!active} onPress={onManageTasks}>
            {t(empty ? "Add a task" : "Manage tasks")}
          </Button>
        </View>
      )}
    </View>
  );
}
function taskSummaryNotice(
  t: ResponsibilityRenderState["t"],
  online: boolean,
  supported: boolean,
  authorized: boolean,
  state: ResponsibilityState,
) {
  if (!online) return t("Computer offline");
  if (!supported) return t("Task reporting unavailable on this computer");
  if (!authorized) return t("Task access unavailable");
  if (!state.ready || !state.controlsReady) return t("Loading tasks…");
  return "";
}
function renderResponsibilityAvailability({
  t,
  state,
  active,
  labels,
  target,
  online,
  supported,
  visible,
  authorized,
}: ResponsibilityRenderState &
  Pick<BotsResponsibilitiesPanelProps, "labels" | "online" | "supported"> & {
    target: ResponsibilitySelection;
    visible: boolean;
    authorized: boolean;
  }) {
  return (
    <>
      <View style={styles.intro}>
        <Text style={styles.text}>
          {t(
            "Checks run on {{computer}} and require it online. Closing Bots leaves authorized work running.",
            { computer: labels.computer },
          )}
        </Text>
        <Text style={styles.muted}>
          {labels.computer} · {target.provider} / {target.model ?? t("Provider default")}
        </Text>
      </View>
      {!online && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "{{computer}} is offline. Reconnect it to inspect current progress or change future checks.",
            { computer: labels.computer },
          )}
        </Text>
      )}
      {online && !supported && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "Update Amble on this device and computer for responsibility support. Existing conversations, tools and schedules remain available.",
          )}
        </Text>
      )}
      {visible && online && supported && !authorized && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "Access to this conversation changed. Review its current grants before reopening responsibility controls.",
          )}
        </Text>
      )}
      {active && !state.ready && !state.draftError && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Loading saved responsibility drafts…")}
        </Text>
      )}
    </>
  );
}

function renderResponsibilityActions({
  t,
  state,
  active,
  disabled,
  size,
  ports,
  refresh,
  open,
  connections,
  schedules,
  newResponsibility,
  editorOpen,
}: ResponsibilityRenderState &
  Pick<BotsResponsibilitiesPanelProps, "ports"> & {
    refresh(): void;
    open(): void;
    connections(): void;
    schedules(): void;
    newResponsibility(): void;
    editorOpen: boolean;
  }) {
  return (
    <View style={styles.footer}>
      {
        <Button
          size={size}
          variant={editorOpen && state.editor === "new" ? "ghost" : "secondary"}
          disabled={disabled}
          onPress={newResponsibility}
        >
          {t(editorOpen && state.editor === "new" ? "Hide task form" : "Add a task")}
        </Button>
      }
      <View style={styles.row}>
        <RefreshTasks
          disabled={!active || state.busy || state.inspecting}
          busy={state.busy || state.inspecting}
          refresh={refresh}
        />
        <DropdownMenu>
          <ToolbarButton
            kind="menu"
            compact={size === "md"}
            label={t("Task options")}
            disabled={!active}
          >
            <ThemedMore uniProps={toolbarIconProps} />
          </ToolbarButton>
          <DropdownMenuContent>
            {ports.openConversation && (
              <DropdownMenuItem onSelect={open}>{t("Open full workspace")}</DropdownMenuItem>
            )}
            {ports.openConnections && (
              <DropdownMenuItem onSelect={connections}>
                {t("Connections & approvals")}
              </DropdownMenuItem>
            )}
            {ports.openSchedules && (
              <DropdownMenuItem onSelect={schedules}>{t("Advanced schedules")}</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    </View>
  );
}

function renderResponsibilityDraftFeedback({
  t,
  state,
  active,
  size,
  retryDraft,
}: ResponsibilityRenderState & { retryDraft(): void }) {
  return (
    <>
      {state.draftError && (
        <View style={styles.section}>
          <Text accessibilityRole="alert" style={styles.error}>
            {t(
              "Draft persistence needs attention. Your current edits are retained; host saves stay blocked.",
            )}{" "}
            {state.draftError}
          </Text>
          <Button
            size={size}
            variant="outline"
            disabled={!active || state.busy}
            onPress={retryDraft}
          >
            {t("Retry saving draft")}
          </Button>
        </View>
      )}
      {state.error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.error}
        </Text>
      )}
      {state.notice && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t(state.notice)}
        </Text>
      )}
      {state.savingDraft && (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          {t("Saving draft…")}
        </Text>
      )}
    </>
  );
}

function renderResponsibilityDirectory({
  t,
  state,
  model,
  active,
  disabled,
  size,
  ports,
  labels,
}: ResponsibilityRenderState & Pick<BotsResponsibilitiesPanelProps, "ports" | "labels">) {
  return (
    <>
      {active && state.controlsReady && state.pending && (
        <ResponsibilityRecovery
          model={model}
          state={state}
          disabled={!active || state.busy}
          size={size}
        />
      )}
      {state.controlsReady &&
        state.controls.length === 0 &&
        !state.busy &&
        !state.pending &&
        active && (
          <View style={styles.record}>
            <Text style={styles.heading}>{t("Give this bot a task")}</Text>
            <Text style={styles.muted}>{t("Choose an outcome and when to check in.")}</Text>
          </View>
        )}
      {active &&
        taskGroups.map((group) => {
          const controls = state.controls.filter(
            (control) =>
              taskGroup(
                control,
                state.records.find((entry) => entry.id === control.id),
              ) === group,
          );
          if (!controls.length) return null;
          return (
            <SettingsSection
              key={group}
              title={`${t(taskGroupLabels[group])} · ${controls.length}`}
            >
              {controls.map((control) => {
                const record = state.records.find((entry) => entry.id === control.id);
                return record ? (
                  <ResponsibilityRecord
                    key={control.id}
                    record={record}
                    model={model}
                    disabled={disabled}
                    size={size}
                    canStop={!!ports.exactStop}
                    computer={labels.computer}
                  />
                ) : (
                  <ResponsibilityRestricted
                    key={control.id}
                    control={control}
                    model={model}
                    disabled={disabled}
                    size={size}
                    loading={state.inspecting && !control.code && !state.privateErrors[control.id]}
                    error={state.privateErrors[control.id]}
                  />
                );
              })}
            </SettingsSection>
          );
        })}
    </>
  );
}

function renderResponsibilityEditor({
  t,
  state,
  model,
  active,
  disabled,
  size,
  sourcesSupported,
  sourceRulesSupported,
  runOnSupported,
}: ResponsibilityRenderState &
  Pick<
    BotsResponsibilitiesPanelProps,
    "sourcesSupported" | "sourceRulesSupported" | "runOnSupported"
  >) {
  const editor = state.editor;
  const editorAvailable =
    editor === "new" || (!!editor && state.records.some((record) => record.id === editor.id));
  return (
    <>
      {active && state.controlsReady && state.editor && !editorAvailable && !state.pending && (
        <Text style={styles.muted}>
          {t(
            "Your edit draft is retained on this device. Private details must be available before editing resumes.",
          )}
        </Text>
      )}
      {active &&
        state.controlsReady &&
        state.editor &&
        editorAvailable &&
        !state.review &&
        !state.pending && (
          <ResponsibilityForm
            key={state.editor === "new" ? "new" : `${state.editor.id}:${state.editor.revision}`}
            model={model}
            state={state}
            size={size}
            disabled={disabled}
            sourcesSupported={sourcesSupported}
            sourceRulesSupported={sourceRulesSupported}
            runOnSupported={runOnSupported === true}
          />
        )}
    </>
  );
}

function renderResponsibilityFollowup({
  t,
  state,
  model,
  active,
  disabled,
  size,
  labels,
}: ResponsibilityRenderState & Pick<BotsResponsibilitiesPanelProps, "labels">) {
  return (
    <>
      {active &&
        state.ready &&
        !state.editor &&
        state.records.some((record) => record.desiredState === "paused") && (
          <ResponsibilityInput
            model={model}
            state={state}
            field="nextWakeAt"
            label={t("Next check for resume")}
            hint={t("Include the date, time and UTC offset, for example 2026-10-21T09:00:00-05:00")}
            disabled={disabled}
            size={size}
          />
        )}
      {active && state.review && (
        <ResponsibilityReview
          model={model}
          state={state}
          disabled={disabled}
          size={size}
          computer={labels.computer}
        />
      )}
    </>
  );
}

function ResponsibilityRecovery({
  model,
  state,
  disabled,
  size,
}: {
  model: ResponsibilityModel;
  state: ResponsibilityState;
  disabled: boolean;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const inspect = useCallback(() => {
    void model.refresh();
  }, [model]);
  const retry = useCallback(() => {
    void model.retryExact();
  }, [model]);
  const pending = state.pending;
  if (!pending || !("requestId" in pending.request)) return null;
  return (
    <View style={styles.record} testID="bot-responsibility-recovery">
      <Text style={styles.title}>{t("Inspect the original request")}</Text>
      <Text style={styles.muted}>
        {t(
          "The save may have reached the computer. Its original identity and intent are saved on this device. Inspect before making another change.",
        )}
      </Text>
      <Text selectable style={styles.muted}>
        {t("Request")}: {pending.request.requestId} · {pending.digest}
      </Text>
      <Text style={styles.muted}>
        {t("Original operation")}: {pending.request.action}
      </Text>
      {"id" in pending.request && (
        <Text selectable style={styles.muted}>
          {t("Responsibility")}: {pending.request.id} · {t("Reviewed revision")}:{" "}
          {pending.request.expectedRevision}
        </Text>
      )}
      {state.recovery && (
        <Text style={styles.muted}>
          {t("Host receipt")}: {state.recovery}
        </Text>
      )}
      {state.recovery === "retired" && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "This receipt has retired. Inspect the original conversation and host history; creating a replacement can duplicate work.",
          )}
        </Text>
      )}
      {state.recovery === "prepared" && (
        <Text style={styles.muted}>
          {t(
            "The request is prepared. Its control decision and current-run cleanup are not confirmed; inspect again before retrying the exact request.",
          )}
        </Text>
      )}
      <Button size={size} variant="default" disabled={disabled} onPress={inspect}>
        {t("Inspect original request")}
      </Button>
      {["not_found", "prepared"].includes(state.recovery ?? "") && (
        <Button
          size={size}
          variant="outline"
          disabled={disabled || !state.controlsReady || !!state.draftError}
          onPress={retry}
        >
          {t("Retry exact request")}
        </Button>
      )}
    </View>
  );
}

function desiredStateLabel(value: BotResponsibilityControl["desiredState"]) {
  if (value === "active") return "Active";
  if (value === "paused") return "Paused";
  return "Complete";
}
function ResponsibilityRestricted({
  control,
  model,
  disabled,
  size,
  loading,
  error,
}: {
  control: BotResponsibilityControl;
  model: ResponsibilityModel;
  disabled: boolean;
  size: "sm" | "md";
  loading: boolean;
  error?: string;
}) {
  const { t } = useTranslation();
  const pause = useCallback(() => {
    void model.changeState(control.id, "pause");
  }, [model, control.id]);
  const complete = useCallback(() => {
    void model.changeState(control.id, "complete");
  }, [model, control.id]);
  return (
    <View style={styles.record} testID={`bot-responsibility-restricted-${control.id}`}>
      <Text selectable style={styles.title}>
        {t("Responsibility")}: {control.id}
      </Text>
      <TaskStatus status={control.status} />
      <Text style={styles.muted}>
        {t("Requested state")}: {t(desiredStateLabel(control.desiredState))}
      </Text>
      <Text style={styles.muted}>
        {loading
          ? t("Loading private details…")
          : t(
              "Private details are unavailable. You can pause or complete this responsibility. A different model or source scope requires a newly reviewed responsibility.",
            )}
      </Text>
      {!loading && (
        <Text style={styles.muted}>
          {t(
            "This decision controls future checks. Current-run cleanup is not confirmed here; inspect the original run.",
          )}
        </Text>
      )}
      {(control.code || error) && <Text style={styles.muted}>{control.code ?? error}</Text>}
      <DropdownMenu>
        <ToolbarButton
          kind="menu"
          compact={size === "md"}
          label={t("Task actions: {{name}}", { name: control.id })}
          disabled={disabled}
        >
          <ThemedMore uniProps={toolbarIconProps} />
        </ToolbarButton>
        <DropdownMenuContent>
          {control.desiredState === "active" && (
            <DropdownMenuItem onSelect={pause}>{t("Pause responsibility")}</DropdownMenuItem>
          )}
          {control.desiredState !== "complete" && (
            <DropdownMenuItem onSelect={complete}>{t("Complete responsibility")}</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </View>
  );
}
function ResponsibilityRecord({
  record,
  model,
  disabled,
  size,
  canStop,
  computer,
}: {
  record: BotResponsibility;
  model: ResponsibilityModel;
  disabled: boolean;
  size: "sm" | "md";
  canStop: boolean;
  computer: string;
}) {
  const { t } = useTranslation();
  const edit = useCallback(() => model.edit(record.id), [model, record.id]);
  const pause = useCallback(() => {
    void model.changeState(record.id, "pause");
  }, [model, record.id]);
  const resume = useCallback(() => {
    void model.changeState(record.id, "resume");
  }, [model, record.id]);
  const complete = useCallback(() => {
    void model.changeState(record.id, "complete");
  }, [model, record.id]);
  const stop = useCallback(() => {
    void model.stop(record.id);
  }, [model, record.id]);
  const [details, setDetails] = useState(false);
  const toggleDetails = useCallback(() => setDetails((value) => !value), []);
  const expanded = useMemo(() => ({ expanded: details }), [details]);
  return (
    <View style={styles.record} testID={`bot-responsibility-${record.id}`}>
      <View style={styles.header}>
        <View style={styles.column}>
          <Text style={styles.title} numberOfLines={2}>
            {record.name}
          </Text>
          <TaskStatus status={record.status} />
        </View>
        <DropdownMenu>
          <ToolbarButton
            kind="menu"
            compact={size === "md"}
            label={t("Task actions: {{name}}", { name: record.name })}
            disabled={disabled}
          >
            <ThemedMore uniProps={toolbarIconProps} />
          </ToolbarButton>
          <DropdownMenuContent>
            {record.desiredState === "active" && (
              <DropdownMenuItem onSelect={pause}>{t("Pause responsibility")}</DropdownMenuItem>
            )}
            {record.desiredState === "paused" && (
              <DropdownMenuItem onSelect={resume}>{t("Resume responsibility")}</DropdownMenuItem>
            )}
            {record.desiredState !== "complete" && (
              <DropdownMenuItem onSelect={complete}>
                {t("Complete responsibility")}
              </DropdownMenuItem>
            )}
            {record.activeWake?.phase === "admitted" && record.activeWake.runId && (
              <DropdownMenuItem disabled={!canStop} onSelect={stop}>
                {t("Stop this exact run")}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
      <Text style={styles.text}>{record.objective}</Text>
      <Text style={styles.muted} numberOfLines={2}>
        {record.progress || t("No progress reported")}
      </Text>
      <Text style={styles.muted}>
        {t("Next check")}: {record.nextWakeAt ?? t("None scheduled")}
      </Text>
      <View style={styles.row}>
        {record.desiredState !== "complete" && (
          <Button
            size={size}
            variant="outline"
            disabled={disabled}
            accessibilityLabel={t("Edit {{name}}", { name: record.name })}
            onPress={edit}
          >
            {t("Review & edit")}
          </Button>
        )}
        <Button
          size={size}
          variant="ghost"
          accessibilityState={expanded}
          leftIcon={details ? ChevronUp : ChevronDown}
          onPress={toggleDetails}
        >
          {t(details ? "Hide task details" : "Task details")}
        </Button>
      </View>
      {details && (
        <View style={styles.section}>
          <Text style={styles.muted}>
            {computer} · {record.provider} / {record.model ?? t("Provider default")}
          </Text>
          {renderResponsibilityRecordStatus(record, t)}
        </View>
      )}
    </View>
  );
}

function renderResponsibilityRecordStatus(
  record: BotResponsibility,
  t: ReturnType<typeof useTranslation>["t"],
) {
  return (
    <>
      <Text style={styles.muted}>
        {t("Update criteria")}: {record.updateCriteria}
      </Text>
      <Text style={styles.muted}>
        {t("Progress")}: {record.progress || t("No progress reported")}
      </Text>
      <Text style={styles.muted}>
        {t("Next check")}: {record.nextWakeAt ?? t("None scheduled")}
      </Text>
      <Text style={styles.muted}>
        {t("Wake budget")}: {record.wakesUsed} / {record.budget.maxWakes} · {t("Expires")}:{" "}
        {record.budget.expiresAt}
      </Text>
      <Text style={styles.muted}>
        {t("Last successful coverage")}:{" "}
        {record.lastSuccessfulCoverage
          ? `${record.lastSuccessfulCoverage.checkedAt} · ${record.lastSuccessfulCoverage.complete ? t("Complete") : t("Partial")}`
          : t("No successful source coverage recorded")}
      </Text>
      {record.lastReport && <Text style={styles.text}>{record.lastReport.summary}</Text>}
      {record.lastReport?.coverage && !record.lastReport.coverage.complete && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t("The latest check had incomplete coverage. Last successful coverage is unchanged.")}
        </Text>
      )}
      {record.status === "blocked" && (
        <Text style={styles.muted}>
          {t(
            "Open Connections & approvals or the original conversation to resolve the required decision",
          )}
        </Text>
      )}
      {record.status === "unavailable" && (
        <Text style={styles.muted}>
          {t(
            "Review source setup and current grants, then inspect status. A failed check does not establish coverage.",
          )}
        </Text>
      )}
      {record.status === "recovery_required" && (
        <Text accessibilityRole="alert" style={styles.muted}>
          {t(
            "Inspect the original run and exact source action before another check. An unknown outcome must not be replayed.",
          )}
        </Text>
      )}
      {record.cleanup !== "none" && (
        <Text style={styles.muted}>
          {t("Current-run cleanup")}: {record.cleanup}
        </Text>
      )}
      {record.desiredState === "paused" && record.cleanup === "stopping" && (
        <Text style={styles.muted}>
          {t("Future checks are paused; the current run is still stopping")}
        </Text>
      )}
    </>
  );
}

function ResponsibilityReview({
  model,
  state,
  disabled,
  size,
  computer,
}: {
  model: ResponsibilityModel;
  state: ResponsibilityState;
  disabled: boolean;
  size: "sm" | "md";
  computer: string;
}) {
  const { t } = useTranslation();
  const save = useCallback(() => {
    void model.submitReview();
  }, [model]);
  const back = useCallback(() => model.cancelReview(), [model]);
  const review = state.review;
  if (!review || (review.action !== "create" && review.action !== "edit")) return null;
  return (
    <View style={styles.record} testID="bot-responsibility-review">
      <Text style={styles.title}>
        {t("Review responsibility")}: {review.name}
      </Text>
      <Text style={styles.text}>{review.objective}</Text>
      <Text style={styles.muted}>
        {computer} · {review.expectedProvider} / {review.expectedModel ?? t("Provider default")}
      </Text>
      <Text style={styles.muted}>
        {t("Next check")}: {review.nextWakeAt} · {t("Maximum wakes")}: {review.budget.maxWakes} ·{" "}
        {t("Expires")}: {review.budget.expiresAt}
      </Text>
      <Text style={styles.text}>
        {t("Send an update when")}: {review.updateCriteria}
      </Text>
      {review.sourceRule && (
        <Text style={styles.muted}>
          {t("Scheduled source snapshots")}: {review.sourceRule.everyMs / 60_000}{" "}
          {t("minutes after settlement")}; {t("unchanged backoff cap")}:{" "}
          {review.sourceRule.maxUnchangedEveryMs / 60_000} {t("minutes")};{" "}
          {t("source collection deadline")}: {review.sourceRule.maxCheckMs / 1_000} {t("seconds")}.{" "}
          {t(
            "First baseline and unchanged results stay quiet. Existing model permissions and costs apply.",
          )}
        </Text>
      )}
      {review.sourceCeiling.map((source) => (
        <Text selectable key={source.seal} style={styles.muted}>
          {source.serverName} ·{" "}
          {source.operation.kind === "tool"
            ? `${source.operation.name} ${JSON.stringify(source.operation.arguments)}`
            : source.operation.uri}{" "}
          · {t("Exact operation scope")}
        </Text>
      ))}
      {!review.sourceCeiling.length && (
        <Text style={styles.muted}>
          {t("No connected source operations are authorized by this responsibility")}
        </Text>
      )}
      <View style={styles.row}>
        <Button
          size={size}
          variant="default"
          disabled={disabled || !!state.draftError}
          onPress={save}
        >
          {t("Save responsibility")}
        </Button>
        <Button size={size} variant="ghost" disabled={disabled} onPress={back}>
          {t("Back to editing")}
        </Button>
      </View>
    </View>
  );
}
