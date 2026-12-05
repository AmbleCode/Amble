import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/ui/status-badge";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import {
  getHostRuntimeStore,
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHosts,
} from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { openHarnessExperimentSettings, type HarnessSettingsState } from "./model";
import type {
  HarnessExperimentKind,
  HarnessExperimentReport,
  HarnessExperimentSelectionSnapshot,
} from "@getpaseo/protocol/harness-experiments";

const REASONS: Record<NonNullable<HarnessSettingsState["reason"]>, string> = {
  offline: "Connect to this computer to manage experimental workflows.",
  unsupported: "Update Amble on this computer to try adaptive workflows.",
  owner: "Only people with Full Access can enable experimental workflows.",
  project: "Choose a project to manage its experimental workflows.",
};
const ERRORS: Record<NonNullable<HarnessSettingsState["error"]>, string> = {
  denied: "Access changed. Reconnect with Full Access and refresh.",
  load: "The setting could not be loaded. Refresh to try again.",
  save_unknown: "The change could not be confirmed. Refresh before trying again.",
  conflict:
    "Another connection enabled a test harness for this project. Refresh to check its state.",
};
const HARNESS_OPTIONS = [
  { id: "off", value: "off", label: "Off", testID: "harness-choice-off" },
  {
    id: "adaptive",
    value: "adaptive",
    label: "Adaptive source workflow",
    description: "Compares bounded source evidence profiles.",
    testID: "harness-choice-adaptive",
  },
  {
    id: "harness2",
    value: "harness2",
    label: "Harness² optimization",
    description: "Proposes source layouts, checks coverage and combines supported improvements.",
    testID: "harness-choice-harness2",
  },
] satisfies Array<{
  id: string;
  value: HarnessExperimentKind | "off";
  label: string;
  description?: string;
  testID: string;
}>;
const OUTCOMES: Record<HarnessExperimentReport["outcome"], string> = {
  baseline: "Baseline retained",
  candidate: "Source evidence profile selected",
  rejected: "Proposal rejected; baseline retained",
  canceled: "Experimental run stopped",
  interrupted: "Experimental run interrupted",
  failed: "Experimental run failed",
};

export function HarnessExperimentsSection({ serverId }: { serverId: string }) {
  return <HarnessSettingsBody key={serverId} serverId={serverId} />;
}

function HarnessSettingsBody({ serverId }: { serverId: string }) {
  const visible = usePanelVisible();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "harnessExperiments");
  const selectionSupported = useHostFeature(serverId, "harnessExperimentSelection");
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const projects = useSessionStore((state) => state.sessions[serverId]?.projects);
  const options = useMemo(
    () =>
      Array.from(projects?.values() ?? [])
        .map((project) => ({
          id: project.projectId,
          value: project.projectId,
          label: project.projectCustomName || project.projectDisplayName,
          testID: `harness-project-${project.projectId}`,
        }))
        .sort((left, right) => left.label.localeCompare(right.label)),
    [projects],
  );
  const [selection, setSelection] = useState("");
  const projectId = options.some((option) => option.id === selection)
    ? selection
    : (options[0]?.id ?? null);
  const [model] = useState(openHarnessExperimentSettings);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);

  useEffect(() => {
    if (!visible || !connected || !supported || !owner) return;
    return getHostRuntimeStore().acquireDirectoryDemand(serverId);
  }, [visible, connected, supported, owner, serverId]);
  useEffect(() => {
    model.setContext({
      client,
      projectId,
      active: visible,
      connected,
      supported,
      selectionSupported,
      owner,
    });
    return () => model.deactivate();
  }, [model, client, projectId, visible, connected, supported, selectionSupported, owner]);
  const refresh = useCallback(() => void model.refresh(), [model]);
  const available = visible && owner && connected && supported;
  const currentScope = available && state.projectId === projectId;
  const snapshot = currentScope ? state.snapshot : null;
  const busy = state.status === "loading" || state.status === "saving";
  const experimentalBadge = useMemo(() => <StatusBadge label="Experimental" />, []);

  return (
    <SettingsSection
      title="Test harnesses"
      trailing={experimentalBadge}
      testID="harness-experiments-settings"
    >
      <View style={settingsStyles.card}>
        <View style={[settingsStyles.row, styles.projectRow]}>
          <Text style={settingsStyles.rowTitle}>Project</Text>
          <SelectField
            label="Project"
            field={false}
            title="Choose project"
            options={options}
            value={projectId}
            selectedDisplay={options.find((option) => option.id === projectId) ?? null}
            onChange={setSelection}
            placeholder="Choose a project"
            emptyText="No projects on this computer"
            searchable
            disabled={!available}
            testID="harness-experiment-project"
            triggerTestID="harness-experiment-project-trigger"
          />
          <Text style={settingsStyles.rowHint}>
            Applies only to the selected project on {host?.label || "this computer"}.
          </Text>
        </View>
        <HarnessConsent
          model={model}
          snapshot={snapshot}
          selectionSupported={selectionSupported}
          canChange={visible && currentScope && state.status === "ready"}
        />
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {selectionSupported ? "About Harness² optimization" : "Experimental source evidence"}
            </Text>
            {selectionSupported ? (
              <Text style={settingsStyles.rowHint}>
                Proposes two source layouts, checks their coverage and combines supported
                improvements before answering.
              </Text>
            ) : null}
            <Text style={settingsStyles.rowHint}>
              Changes are limited to source evidence presentation. Amble retains the baseline when a
              candidate fails its evidence checks. Answer-quality gains have not been established.
            </Text>
            <Text style={settingsStyles.rowHint}>
              Up to two extra model calls per eligible turn can add cost and time. Amble uses the
              selected provider and model. Turning this off stops an active experimental turn; you
              can continue with the usual workflow.
            </Text>
          </View>
        </View>
        <HarnessSettingsStatus
          state={state}
          enabled={snapshot?.enabled}
          canRefresh={available && Boolean(projectId)}
          busy={busy}
          refresh={refresh}
          selectionSupported={selectionSupported}
        />
        <HarnessLastReport report={snapshot?.lastReport} />
      </View>
    </SettingsSection>
  );
}

function selectedHarnessValue(
  snapshot: HarnessExperimentSelectionSnapshot | null,
): HarnessExperimentKind | "off" | null {
  if (!snapshot) return null;
  return snapshot.enabled ? snapshot.harness : "off";
}

function HarnessConsent({
  model,
  snapshot,
  selectionSupported,
  canChange,
}: {
  model: ReturnType<typeof openHarnessExperimentSettings>;
  snapshot: HarnessSettingsState["snapshot"];
  selectionSupported: boolean;
  canChange: boolean;
}) {
  const selectionSnapshot = snapshot?.version === 2 ? snapshot : null;
  const selectedHarness = selectedHarnessValue(selectionSnapshot);
  const toggle = useCallback((enabled: boolean) => void model.setEnabled(enabled), [model]);
  const selectHarness = useCallback(
    (harness: HarnessExperimentKind | "off") => {
      void model.setHarness(
        harness === "off" ? (selectionSnapshot?.harness ?? "adaptive") : harness,
        harness !== "off",
      );
    },
    [model, selectionSnapshot?.harness],
  );

  if (!selectionSupported)
    return (
      <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>Try adaptive workflows</Text>
          <Text style={settingsStyles.rowHint}>
            Let Amble test bounded changes to how an eligible agent retains source evidence.
          </Text>
        </View>
        <Switch
          value={snapshot?.enabled === true}
          onValueChange={toggle}
          disabled={!canChange}
          accessibilityLabel="Try adaptive workflows for this project"
          testID="harness-experiment-enabled"
        />
      </View>
    );

  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder, styles.projectRow]}>
      <Text style={settingsStyles.rowTitle}>Test harness</Text>
      <SelectField<HarnessExperimentKind | "off">
        label="Test harness"
        field={false}
        title="Choose test harness"
        options={HARNESS_OPTIONS}
        value={selectedHarness}
        selectedDisplay={HARNESS_OPTIONS.find((option) => option.value === selectedHarness) ?? null}
        onChange={selectHarness}
        placeholder="Choose a test harness"
        emptyText="No test harnesses available"
        disabled={!canChange || !selectionSnapshot || selectionSnapshot.projectOccupied}
        testID="harness-experiment-selection"
        triggerTestID="harness-experiment-selection-trigger"
      />
      <Text style={settingsStyles.rowHint}>
        One test harness can be enabled per project. Changing it stops any active experimental turn.
      </Text>
      {selectionSnapshot?.projectOccupied ? (
        <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
          Another connection has a test harness enabled for this project. Turn it off from that
          connection, then refresh.
        </Text>
      ) : null}
    </View>
  );
}

function statusLabel(state: HarnessSettingsState, enabled: boolean | undefined): string {
  if (state.status === "saving") return "Saving…";
  if (state.status === "loading") return "Loading…";
  if (state.status === "error") return "Setting not confirmed";
  if (enabled === undefined) return "Setting unavailable";
  if (state.snapshot?.version === 2 && state.snapshot.projectOccupied)
    return "In use on another connection";
  return enabled ? "On for eligible read-only conversations" : "Off";
}

function HarnessSettingsStatus({
  state,
  enabled,
  canRefresh,
  busy,
  refresh,
  selectionSupported,
}: {
  state: HarnessSettingsState;
  enabled: boolean | undefined;
  canRefresh: boolean;
  busy: boolean;
  refresh(): void;
  selectionSupported: boolean;
}) {
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle} accessibilityLiveRegion="polite">
          {statusLabel(state, enabled)}
        </Text>
        {state.reason ? <Text style={settingsStyles.rowHint}>{REASONS[state.reason]}</Text> : null}
        {state.error ? (
          <Text style={settingsStyles.rowError} accessibilityRole="alert">
            {ERRORS[state.error]}
          </Text>
        ) : null}
        <Text style={settingsStyles.rowHint}>
          Requires Plan permission mode in remote-model sessions. Native provider runtimes keep
          their usual workflow. Conversations keep their history.
        </Text>
        {!selectionSupported ? (
          <Text style={settingsStyles.rowHint}>
            Update Amble on this computer to choose the separate Harness² experiment.
          </Text>
        ) : null}
      </View>
      {canRefresh ? (
        <Button variant="outline" size="sm" onPress={refresh} disabled={busy}>
          Refresh
        </Button>
      ) : null}
    </View>
  );
}

function HarnessLastReport({ report }: { report: HarnessExperimentReport | null | undefined }) {
  if (!report) return null;
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>Last run: {OUTCOMES[report.outcome]}</Text>
        <Text style={settingsStyles.rowHint}>
          {report.proposals} proposals · {report.evaluations} evidence checks ·{" "}
          {report.evidenceItems} source items
        </Text>
        <Text style={settingsStyles.rowHint}>
          Evidence checks measure source retention; they do not prove a better answer.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  projectRow: { flexDirection: "column", alignItems: "stretch", gap: theme.spacing[2] },
}));
