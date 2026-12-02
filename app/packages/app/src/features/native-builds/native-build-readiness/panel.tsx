import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import type {
  NativeBuildReadinessItemId,
  NativeBuildReadinessRecovery,
  NativeBuildReadinessStatus,
  NativeBuildReadinessRequirement,
} from "@getpaseo/protocol/native-build-readiness";
import type { NativeBuildReadinessModel, NativeBuildReadinessState } from "./model";

export interface NativeBuildReadinessPanelProps {
  model: NativeBuildReadinessModel;
  active?: boolean;
  labels: { project: string; computer: string; target: string };
}
const LABELS: Record<NativeBuildReadinessItemId, string> = {
  macos: "Mac build host",
  source: "Saved source",
  configuration: "Project configuration",
  "native-target": "Selected target",
  xcode: "Xcode",
  "xcode-first-launch": "Xcode setup",
  "simulator-runtime": "Selected Simulator runtime",
  "project-dependencies": "Project dependencies",
  cocoapods: "CocoaPods dependencies",
  storage: "Build storage",
  "desktop-session": "Desktop session",
  signing: "Code signing",
  fastlane: "Export tools",
  "flutter-sdk": "Flutter SDK",
  "flutter-engine-artifacts": "Flutter engine artifacts",
  "flutter-packages": "Flutter packages",
  "flutter-native-project": "Flutter native project",
  "flutter-native-dependencies": "Flutter native dependencies",
};
const STATUSES: Record<NativeBuildReadinessStatus, string> = {
  ready: "Ready",
  missing: "Missing",
  unknown: "Unknown",
  unsupported: "Unsupported",
  "not-required": "Not required",
};
const RECOVERY: Record<NativeBuildReadinessRecovery, string> = {
  "check-source-sync": "Review source sync",
  "open-native-preview": "Review native target",
  "open-project-setup": "Review project setup",
  "open-release-tools": "Open Release tools",
  "show-mac-toolchain-setup": "Show Xcode setup",
  "show-signing-setup": "Show signing setup",
  "check-build-storage": "Review build storage",
  "install-flutter": "Show Flutter setup",
  "prepare-flutter-packages": "Review Flutter packages",
  "prepare-native-project": "Review native preparation",
  "select-supported-host": "Choose a supported computer",
  "retry-readiness": "Check again",
};
function readinessSummary(state: NativeBuildReadinessState): string {
  if (state.phase === "unavailable")
    return "Readiness is unavailable on this connection. Reconnect or update the selected host.";
  if (state.phase === "checking") return "Checking the selected computer and project…";
  if (state.phase === "failed")
    return "The check could not finish. Check access and the selected project, then try again.";
  if (state.phase === "cancelled") return "Readiness check cancelled.";
  if (state.report?.status === "ready")
    return "Prerequisites checked. Build and export results still require their own verification.";
  if (state.report?.status === "needs-setup") return "Complete the missing setup before building.";
  if (state.report?.status === "unsupported")
    return "This computer or target does not support the selected build.";
  if (state.report) return "Some prerequisites could not be verified. Review the unknown items.";
  return "Check prerequisites for this project and selected build.";
}
function ReadinessRow({
  item,
  index,
  model,
  state,
  enabled,
  size,
}: {
  item: NativeBuildReadinessRequirement;
  index: number;
  model: NativeBuildReadinessModel;
  state: NativeBuildReadinessState;
  enabled: boolean;
  size: "sm" | "md";
}) {
  const recovery = item.recovery;
  const handleRecovery = useCallback(() => {
    if (recovery) void model.recover(recovery);
  }, [model, recovery]);
  const canRecover =
    recovery &&
    recovery !== "retry-readiness" &&
    item.status !== "ready" &&
    item.status !== "not-required" &&
    state.canRecover &&
    !state.stale;
  return (
    <View style={[styles.row, index > 0 && styles.divider]}>
      <View style={styles.rowText}>
        <Text style={styles.label}>{LABELS[item.id]}</Text>
        <Text style={styles.note}>
          {STATUSES[item.status]}
          {!item.required && item.status !== "not-required" ? " · Optional" : ""}
        </Text>
      </View>
      {canRecover ? (
        <Button
          size={size}
          variant="outline"
          disabled={!enabled || state.phase === "checking"}
          accessibilityLabel={`${RECOVERY[recovery]} for ${LABELS[item.id]}`}
          onPress={handleRecovery}
        >
          {RECOVERY[recovery]}
        </Button>
      ) : null}
    </View>
  );
}
function ReadinessRows({
  model,
  state,
  enabled,
  size,
}: {
  model: NativeBuildReadinessModel;
  state: NativeBuildReadinessState;
  enabled: boolean;
  size: "sm" | "md";
}) {
  return (
    <View style={styles.rows}>
      {state.report?.requirements.map((item, index) => (
        <ReadinessRow
          key={item.id}
          item={item}
          index={index}
          model={model}
          state={state}
          enabled={enabled}
          size={size}
        />
      ))}
    </View>
  );
}
export function NativeBuildReadinessPanel(props: NativeBuildReadinessPanelProps) {
  useEffect(() => {
    props.model.setActive(props.active !== false);
  }, [props.model, props.active]);
  useEffect(() => () => props.model.close(), [props.model]);
  return <NativeBuildReadinessView {...props} />;
}
export function NativeBuildReadinessView({
  model,
  active = true,
  labels,
}: NativeBuildReadinessPanelProps) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const enabled = active && state.active;
  const checking = state.phase === "checking";
  const summary = readinessSummary(state);
  const size = compact ? "md" : "sm";
  return (
    <View style={styles.panel} testID="native-build-readiness">
      <Text style={styles.title}>Build readiness</Text>
      <Text style={styles.scope}>
        {labels.project} · {labels.computer} · {labels.target}
      </Text>
      <Text style={styles.note} accessibilityLiveRegion="polite">
        {summary}
      </Text>
      {state.stale ? (
        <Text style={styles.note}>Previous check — refresh before relying on these results.</Text>
      ) : null}
      {state.report ? (
        <ReadinessRows model={model} state={state} enabled={enabled} size={size} />
      ) : null}
      {state.report ? (
        <Text style={styles.note}>Checked {new Date(state.report.checkedAt).toLocaleString()}</Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          onPress={model.check}
          disabled={!enabled || checking}
          loading={checking}
        >
          {state.report ? "Check again" : "Check readiness"}
        </Button>
        {checking ? (
          <Button size={size} variant="outline" onPress={model.cancel}>
            Cancel check
          </Button>
        ) : null}
      </View>
      {state.code ? (
        <Text style={styles.code} selectable>
          {state.code}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  panel: { minWidth: 0, gap: theme.spacing[3] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  scope: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  rows: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    minWidth: 0,
  },
  row: {
    padding: theme.spacing[3],
    gap: theme.spacing[2],
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    minWidth: 0,
  },
  rowText: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: theme.spacing[1] },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  code: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.code,
    fontFamily: theme.fontFamily.mono,
    flexShrink: 1,
  },
}));
