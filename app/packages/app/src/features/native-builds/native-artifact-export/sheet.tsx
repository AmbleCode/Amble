import { useEffect, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { NativeArtifactExportMethod } from "@getpaseo/protocol/native-artifact-export";
import type { NativeArtifactExportModel, NativeArtifactExportState } from "./model";

const methods: { id: string; value: NativeArtifactExportMethod; label: string }[] = [
  { id: "development", value: "development", label: "Development" },
  { id: "ad-hoc", value: "ad-hoc", label: "Ad Hoc" },
  { id: "app-store", value: "app-store", label: "App Store" },
];
const labels: Record<string, string> = {
  source: "Synchronized source",
  macos: "Mac",
  xcode: "Xcode",
  fastlane: "Fastlane",
  "native-target": "iOS target",
  signing: "Signing identity",
  storage: "Build storage",
};
const recovery: Record<string, string> = {
  "check-source-sync": "Check the synchronized source before reviewing again.",
  "open-native-preview": "Select an available iOS target in Native preview.",
  "open-release-tools": "Open Release tools to check Fastlane on the selected Mac.",
  "show-mac-toolchain-setup": "Finish Xcode setup on the selected Mac, then check again.",
  "show-signing-setup": "Check signing and provisioning in Xcode on the selected Mac.",
  "check-build-storage": "Check the selected Mac’s configured build storage, then check again.",
};
const phases: Record<string, string> = {
  idle: "Choose an export method, then review this build.",
  reviewing: "Checking export requirements…",
  reviewed: "Review the Mac, source and export method before starting.",
  running: "Archiving and exporting on the selected Mac…",
  unknown: "The export result is unknown. Check export before starting another.",
  completed: "Signed IPA ready to download.",
  cancelled: "Export cancelled.",
  failed: "Export could not finish. Review the requirements and try again.",
  downloading: "Downloading the verified IPA…",
  saved: "IPA saved on this computer.",
  "handed-off": "Download handed to this device.",
};
const sheetHeader = { title: "Export signed IPA" };
const sheetSnapPoints = ["85%"];
export interface NativeArtifactExportSheetProps {
  visible: boolean;
  model: NativeArtifactExportModel;
  onClose(): void;
}
export function NativeArtifactExportSheet({
  visible,
  model,
  onClose,
}: NativeArtifactExportSheetProps) {
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={onClose}
      header={sheetHeader}
      snapPoints={sheetSnapPoints}
    >
      <NativeArtifactExportView model={model} active={visible} />
    </AdaptiveModalSheet>
  );
}
export function NativeArtifactExportView({
  model,
  active = true,
}: {
  model: NativeArtifactExportModel;
  active?: boolean;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  useEffect(() => {
    model.setActive(active);
    return () => model.setActive(false);
  }, [model, active]);
  const busy = state.busy || ["reviewing", "running", "downloading"].includes(state.phase);
  const chosen = methods.find((method) => method.value === state.method)!;
  return (
    <View style={styles.content} testID="native-artifact-export">
      <Text style={styles.text}>{state.input.labels.project}</Text>
      <Text style={styles.muted}>
        {state.input.labels.mac} · {state.input.labels.target}
      </Text>
      <SelectField
        label="Export method"
        value={state.method}
        selectedDisplay={chosen}
        options={methods}
        onChange={model.setMethod}
        placeholder="Choose method"
        emptyText="No export method"
        size={size}
        disabled={busy}
      />
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {phases[state.phase]}
      </Text>
      {state.inspection?.requirements.map((item) => (
        <View key={item.id}>
          <View style={styles.requirement}>
            <Text style={styles.text}>{labels[item.id]}</Text>
            <Text style={styles.muted}>{item.status.replace("-", " ")}</Text>
          </View>
          {item.recoveryId && <Text style={styles.muted}>{recovery[item.recoveryId]}</Text>}
        </View>
      ))}
      {state.inspection && (
        <Text style={styles.muted}>
          Automatic signing uses the selected Mac’s Xcode setup. Missing signing or provisioning may
          require setup on that Mac.
        </Text>
      )}
      {state.method === "app-store" && (
        <Text style={styles.muted}>
          The App Store export is for store submission and cannot be installed directly. Export does
          not upload it.
        </Text>
      )}
      {state.receipt && (
        <View style={styles.receipt}>
          <Text style={styles.text}>
            {state.receipt.artifact.fileName} ·{" "}
            {(state.receipt.artifact.size / 1024 / 1024).toFixed(1)} MiB
          </Text>
          <Text style={styles.digest} selectable>
            SHA-256 {state.receipt.artifact.sha256}
          </Text>
          <Text style={styles.muted}>
            Source {state.receipt.source.receipt.digest.slice(0, 12)} · {state.receipt.exportMethod}
            . The source receipt records reviewed files; it does not attest which bytes the compiler
            used.
          </Text>
        </View>
      )}
      {state.timeline?.current && (
        <View style={styles.receipt}>
          <Text style={styles.text}>Export timeline</Text>
          {state.timeline.current.steps.map((step) => (
            <Text key={step.sequence} style={styles.muted}>
              {step.step} · {step.status}
              {step.durationMs === undefined
                ? ""
                : " · " + (step.durationMs / 1000).toFixed(1) + " s"}
            </Text>
          ))}
        </View>
      )}
      {state.progress && (
        <Text style={styles.muted}>
          {(state.progress.received / 1024 / 1024).toFixed(1)} /{" "}
          {(state.progress.total / 1024 / 1024).toFixed(1)} MiB
        </Text>
      )}
      {state.code && (
        <Text style={styles.muted} accessibilityRole="alert">
          {state.code}
        </Text>
      )}
      <NativeArtifactExportActions model={model} state={state} busy={busy} size={size} />
    </View>
  );
}
function NativeArtifactExportActions({
  model,
  state,
  busy,
  size,
}: {
  model: NativeArtifactExportModel;
  state: NativeArtifactExportState;
  busy: boolean;
  size: "md" | "sm";
}) {
  return (
    <View style={styles.actions}>
      {!busy && state.phase !== "unknown" && state.phase !== "reviewed" && !state.receipt && (
        <Button size={size} variant="default" onPress={model.review}>
          Review export
        </Button>
      )}
      {state.phase === "reviewed" && (
        <>
          <Button
            size={size}
            variant="default"
            disabled={state.busy || !state.inspection?.canExport}
            onPress={model.start}
          >
            Export IPA
          </Button>
          <Button size={size} variant="ghost" disabled={state.busy} onPress={model.review}>
            Check again
          </Button>
        </>
      )}
      {state.phase === "unknown" && (
        <Button size={size} variant="default" onPress={model.check}>
          Check export
        </Button>
      )}
      {state.receipt && state.phase !== "downloading" && (
        <Button size={size} variant="default" onPress={model.download}>
          Download IPA
        </Button>
      )}
      {(state.phase === "running" || state.phase === "downloading") && (
        <Button size={size} variant="outline" onPress={model.cancel}>
          Cancel
        </Button>
      )}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { gap: theme.spacing[3], minWidth: 0 },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  requirement: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  receipt: { gap: theme.spacing[2], minWidth: 0 },
  digest: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
