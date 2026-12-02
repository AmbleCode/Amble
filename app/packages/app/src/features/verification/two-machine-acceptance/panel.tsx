import { useCallback, useMemo, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import * as Clipboard from "expo-clipboard";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { settingsStyles } from "@/styles/settings";
import { hostDisplayName } from "@/types/host-connection";
import { exportRedactedTwoMachineReport, TARGET_VERSION } from "./model";
import { readinessSummary } from "./presentation";
import { useTwoMachineReadiness } from "./use-readiness";
import { ComputerCard } from "./computer-card";
import { TwoMachineLivePanel } from "./live-panel";

export function TwoMachineAcceptancePanel({
  primaryServerId,
  onClose,
}: {
  primaryServerId: string;
  onClose(): void;
}) {
  const hosts = useHosts();
  const { height } = useWindowDimensions();
  const options = useMemo(
    () => hosts.map((host) => ({ serverId: host.serverId, label: hostDisplayName(host) })),
    [hosts],
  );
  const [aId, setAId] = useState(
    () =>
      hosts.find(
        (host) =>
          useSessionStore.getState().sessions[host.serverId]?.serverInfo?.platform === "macos",
      )?.serverId ?? primaryServerId,
  );
  const [bId, setBId] = useState(
    () =>
      hosts.find(
        (host) =>
          host.serverId !== aId &&
          useSessionStore.getState().sessions[host.serverId]?.serverInfo?.platform === "windows",
      )?.serverId ??
      hosts.find((host) => host.serverId !== aId)?.serverId ??
      "",
  );
  const { report, inspected, running, stopped, message, setMessage, run, stop, updateReport } =
    useTwoMachineReadiness(aId, bId);
  const header = useMemo<SheetHeader>(
    () => ({
      title: "Two-computer checks",
      subtitle: <Text style={styles.note}>Automatic readiness · Two computers</Text>,
    }),
    [],
  );
  const validPair = !!aId && !!bId && aId !== bId;
  const summary = readinessSummary({
    running,
    validPair,
    stopped,
    report,
    completed: Object.keys(inspected).length,
  });
  const copyReport = useCallback(() => {
    if (!report) return;
    void Clipboard.setStringAsync(exportRedactedTwoMachineReport(report)).then(
      () => setMessage("Redacted report copied."),
      () => setMessage("Could not copy the report."),
    );
  }, [report, setMessage]);
  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={onClose}
      desktopMaxWidth={720}
      desktopHeight={Math.min(700, Math.floor(height * 0.85))}
      testID="two-machine-acceptance-panel"
    >
      <View style={styles.content}>
        <View
          style={[settingsStyles.card, styles.summary]}
          testID="two-machine-summary"
          accessibilityLiveRegion="polite"
        >
          <View style={styles.summaryHeader}>
            <Text style={styles.label}>{summary.title}</Text>
            <StatusBadge {...summary.badge} />
          </View>
          <Text style={styles.note}>{summary.detail}</Text>
          {report && !running ? (
            <Text style={styles.note}>
              Last checked{" "}
              {new Date(report.recordedAt).toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              · Readiness for Amble {TARGET_VERSION}
            </Text>
          ) : null}
          <View style={styles.actions}>
            {running ? (
              <Button variant="outline" size="sm" onPress={stop}>
                Stop check
              </Button>
            ) : (
              <Button
                variant="default"
                size="sm"
                disabled={!validPair}
                onPress={run}
                testID="two-machine-run-preflight"
              >
                Check again
              </Button>
            )}
            {report ? (
              <Button variant="outline" size="sm" onPress={copyReport}>
                Copy redacted report
              </Button>
            ) : null}
          </View>
          {report && (running || stopped) ? (
            <Text style={styles.note}>The saved report contains the previous completed check.</Text>
          ) : null}
        </View>
        {message ? (
          <Text style={styles.note} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
        {!validPair ? (
          <Text style={styles.warning}>
            {aId === bId
              ? "Choose two different computers."
              : "Connect a second computer in Settings → Computers to check both devices."}
          </Text>
        ) : null}
        <ComputerResults
          aId={aId}
          bId={bId}
          options={options}
          selectA={setAId}
          selectB={setBId}
          report={report}
          inspected={inspected}
          running={running}
        />
        {report ? (
          <SettingsDisclosureRow
            key={`${aId}:${bId}`}
            title="Advanced checks"
            description="Live agent tests, installed-device observations and technical results."
            testID="two-machine-advanced"
          >
            <View style={styles.details}>
              <Text style={styles.note}>
                Readiness checks do not verify app interaction, desktop control or release
                acceptance. Live tests require explicitly approved disposable workspaces; device
                observations require evidence.
              </Text>
              <SettingsDisclosureRow
                title="Technical results"
                description="All check statuses and diagnostic codes."
                testID="two-machine-technical"
              >
                {report.checks.map((check) => (
                  <Text key={check.id} style={styles.note}>
                    {check.id}: {check.status} ({check.code})
                  </Text>
                ))}
              </SettingsDisclosureRow>
              <TwoMachineLivePanel aId={aId} bId={bId} report={report} onReport={updateReport} />
            </View>
          </SettingsDisclosureRow>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

function ComputerResults({
  aId,
  bId,
  options,
  selectA,
  selectB,
  report,
  inspected,
  running,
}: {
  aId: string;
  bId: string;
  options: readonly import("./computer-card").HostOption[];
  selectA(id: string): void;
  selectB(id: string): void;
  report: import("./model").TwoMachineReport | null;
  inspected: Partial<Record<"A" | "B", import("./model").MachinePreflight>>;
  running: boolean;
}) {
  const pairBlocked =
    report?.checks.find((check) => check.id === "macos-windows-pair")?.status === "blocked" &&
    report.machines.every((machine) => machine.online);
  return (
    <>
      {pairBlocked && !running ? (
        <Text style={styles.warning}>
          This check requires one macOS computer and one Windows computer.
        </Text>
      ) : null}
      <View style={styles.computers} testID="two-machine-preflight-results">
        <ComputerCard
          alias="A"
          selectedId={aId}
          options={options}
          onSelect={selectA}
          machine={running ? inspected.A : report?.machines[0]}
          running={running}
        />
        <ComputerCard
          alias="B"
          selectedId={bId}
          options={options}
          onSelect={selectB}
          machine={running ? inspected.B : report?.machines[1]}
          running={running}
        />
      </View>
    </>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[4] },
  summary: { padding: theme.spacing[4], gap: theme.spacing[3] },
  summaryHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  computers: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  warning: { color: theme.colors.statusWarning, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  details: { gap: theme.spacing[4] },
}));
