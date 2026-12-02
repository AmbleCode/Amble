import { useCallback, useMemo } from "react";
import { Dimensions, Image, Platform, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { ScrollView } from "@/components/ui/scroll-view";
import { useIsCompactFormFactor } from "@/constants/layout";
import { resolveAppVersion } from "@/utils/app-version";
import { saveGeneratedArchive } from "@/features/file-previews/file-downloads";
import { MAX_REPORT_TEXT, type AppBugReportModel } from "./model";
import { useAppBugReport } from "./use-report";
import type { ReportCapture, ReportPorts, ReportState, ReportText } from "./types";

const ports: ReportPorts = {
  async copyText(text, isActive) {
    if (!isActive()) return;
    if (!(await Clipboard.setStringAsync(text))) throw new Error("REPORT_COPY_FAILED");
  },
  saveArchive: saveGeneratedArchive,
};
const errors: Record<NonNullable<ReportState["error"]>, string> = {
  unsupported: "This host cannot provide report context. Update the host to capture a report.",
  changed: "The app session changed. Capture again; your reproduction notes are kept.",
  capture: "Report context or capture is unavailable. Check app access, then try again.",
  export: "Could not copy or export. Check access and try again; your notes are kept.",
};
const reportFields = ["steps", "expected", "actual"] as const;
const reportLabels: Record<keyof ReportText, string> = {
  steps: "Steps to reproduce",
  expected: "Expected result",
  actual: "Actual result",
};
type ReportControlSize = "sm" | "md";
export interface AppBugReportSheetProps {
  title: string;
  source: ReportCapture;
  width: number;
  height: number;
  previousText?: ReportText;
  onTextChange?(text: ReportText): void;
  onClose(): void;
}

/** Mount only while open, keyed by the existing viewer session owner. */
export function AppBugReportSheet(props: AppBugReportSheetProps) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { model, state, imageUri } = useAppBugReport(
    props.title,
    props.source,
    {
      platform: Platform.OS,
      clientVersion: resolveAppVersion() ?? undefined,
      viewport: { width: props.width, height: props.height },
      clientWindow: Dimensions.get("window"),
    },
    { ...ports, onTextChange: props.onTextChange },
    props.previousText,
  );
  const busy = state.pending || state.phase === "capturing";
  const subtitleStyle = styles.body;
  const header = useMemo(
    () => ({
      title: "Report a problem",
      subtitle: <Text style={subtitleStyle}>{model.metadata.app}</Text>,
    }),
    [model.metadata.app, subtitleStyle],
  );
  const imageSource = useMemo(() => ({ uri: imageUri }), [imageUri]);
  const capture = useCallback(() => {
    void model.capture();
  }, [model]);
  const selectImage = useCallback((value: boolean) => model.select("includeImage", value), [model]);
  const selectDevice = useCallback(
    (value: boolean) => model.select("includeDevice", value),
    [model],
  );
  const exportZip = useCallback(() => {
    void model.export("zip");
  }, [model]);
  const copyText = useCallback(() => {
    void model.export("copy");
  }, [model]);
  return (
    <AdaptiveModalSheet
      visible
      onClose={props.onClose}
      header={header}
      desktopMaxWidth={640}
      testID="app-bug-report-sheet"
    >
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.body}>
          Review the app capture and add reproduction notes. Nothing is sent automatically.
        </Text>
        <PreviousReportNotes model={model} state={state} size={size} />
        {state.error ? (
          <Text style={styles.body} accessibilityRole="alert">
            {errors[state.error]}
          </Text>
        ) : null}
        <Button size={size} variant="outline" disabled={busy} onPress={capture}>
          {captureLabel(state)}
        </Button>
        {state.context ? (
          <View style={styles.section}>
            <Text selectable style={styles.body}>
              Preview session: {state.context.previewSession.replace(/(.{8})(?=.)/g, "$1 ")}
            </Text>
            <Text style={styles.body}>
              Host observed: {new Date(state.context.observedAt).toISOString()}
            </Text>
            <Text style={styles.body}>
              Build/content revision: unknown. Hot reload may change content during this session.
            </Text>
          </View>
        ) : null}
        {imageUri ? (
          <Image
            source={imageSource}
            resizeMode="contain"
            style={styles.image}
            accessibilityLabel="Captured app viewport"
          />
        ) : null}
        <View style={styles.option}>
          <Text style={styles.body}>Include app image in ZIP</Text>
          <Switch
            value={state.includeImage}
            disabled={busy}
            accessibilityLabel="Include app image in ZIP"
            onValueChange={selectImage}
          />
        </View>
        <View style={styles.option}>
          <Text style={styles.body}>Include client details</Text>
          <Switch
            value={state.includeDevice}
            disabled={busy}
            accessibilityLabel="Include client details"
            onValueChange={selectDevice}
          />
        </View>
        {state.includeDevice ? (
          <Text style={styles.body}>
            Client reported: {model.metadata.device.platform}; Amble{" "}
            {model.metadata.device.clientVersion ?? "version unknown"}; preview viewport{" "}
            {model.metadata.device.viewport.width} × {model.metadata.device.viewport.height}.
          </Text>
        ) : null}
        {state.includeDevice && model.metadata.device.clientWindow ? (
          <Text style={styles.body}>
            Client window: {model.metadata.device.clientWindow.width} ×{" "}
            {model.metadata.device.clientWindow.height} (
            {model.metadata.device.clientWindow.width >= model.metadata.device.clientWindow.height
              ? "landscape"
              : "portrait"}
            ).
          </Text>
        ) : null}
        {reportFields.map((field) => (
          <ReportTextField key={field} field={field} model={model} state={state} size={size} />
        ))}
        <Text style={styles.body}>
          Export includes the app label, preview session, host timestamp, unknown build, your notes
          and selected client details/image. No source, logs, cookies or access credentials are
          collected. Review the image and text for private information before sharing.
        </Text>
        <View style={styles.actions}>
          <Button size={size} disabled={busy || state.phase !== "ready"} onPress={exportZip}>
            Export ZIP
          </Button>
          <Button
            size={size}
            variant="outline"
            disabled={busy || state.phase !== "ready"}
            onPress={copyText}
          >
            Copy text
          </Button>
        </View>
        <Text style={styles.body}>
          Copy text includes no image. ZIP uses this device’s save or share dialog.
        </Text>
        {state.result ? (
          <Text style={styles.body} accessibilityLiveRegion="polite">
            {state.result === "copied" ? "Report text copied." : "Export requested on this device."}
          </Text>
        ) : null}
      </ScrollView>
    </AdaptiveModalSheet>
  );
}
function captureLabel(state: ReportState): string {
  if (state.phase === "capturing") return "Capturing app…";
  if (state.context) return "Capture again";
  return "Retry capture";
}
function PreviousReportNotes({
  model,
  state,
  size,
}: {
  model: AppBugReportModel;
  state: ReportState;
  size: ReportControlSize;
}) {
  const restorePrevious = useCallback(() => model.restorePrevious(), [model]);
  if (!state.previousText) return null;
  return (
    <View style={styles.section}>
      <Text style={styles.body}>
        Unsent notes from your previous preview are kept on this screen. Check that they describe
        the current app before using them. The previous image and session were retired.
      </Text>
      <Text selectable style={styles.body}>
        {state.previousText.steps}
        {"\n"}
        {state.previousText.expected}
        {"\n"}
        {state.previousText.actual}
      </Text>
      {!state.steps && !state.expected && !state.actual ? (
        <Button size={size} variant="outline" disabled={state.pending} onPress={restorePrevious}>
          Use previous notes
        </Button>
      ) : null}
    </View>
  );
}
function ReportTextField({
  field,
  model,
  state,
  size,
}: {
  field: keyof ReportText;
  model: AppBugReportModel;
  state: ReportState;
  size: ReportControlSize;
}) {
  const changeText = useCallback((text: string) => model.setText(field, text), [field, model]);
  const label = reportLabels[field];
  return (
    <Field label={label}>
      <FormTextInput
        size={size}
        initialValue={state[field]}
        onChangeText={changeText}
        resetKey={state.textRevision}
        editable={!state.pending}
        maxLength={MAX_REPORT_TEXT}
        multiline
        accessibilityLabel={label}
        testID={`app-report-${field}`}
      />
    </Field>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[3] },
  section: { gap: theme.spacing[2] },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  body: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  image: { width: "100%", aspectRatio: 16 / 10, borderRadius: theme.borderRadius.md },
}));
