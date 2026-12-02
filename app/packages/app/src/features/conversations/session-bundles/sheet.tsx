import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { ArrowLeftRight, CheckCircle2 } from "lucide-react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { ExportPanel } from "./export-panel";
import { ImportPanel } from "./import-panel";
import type { BundleFormState, SessionBundleForm } from "./model";
import type { SessionBundleClient } from "./read";
import { reviewSessionBundle } from "./review";
import { BundleSteps } from "./steps";
import { useSessionBundleForm } from "./use-form";
import type { SessionLinkDependencies } from "./link-model";
import { LinkFooterAction } from "./link-panel";
import { BundleKnowledgeExport, BundleKnowledgeImport } from "./knowledge-panel";
import type { BundleKnowledgeDependencies } from "./knowledge";

const SNAP_POINTS = ["85%", "95%"];
const MODES: SegmentedControlOption<BundleFormState["mode"]>[] = [
  { value: "export", label: "Export" },
  { value: "import", label: "Import reference" },
];
const EXPORT_STEPS = ["Choose", "Review and copy"] as const;
const IMPORT_STEPS = ["Paste", "Check", "Read"] as const;
const ThemedSuccess = withUnistyles(CheckCircle2);
const successColor = (theme: Theme) => ({ color: theme.colors.statusSuccess });
// The same mark as the workspace menu item that opens this sheet.
const ThemedHandoff = withUnistyles(ArrowLeftRight);
const mutedColor = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const HEADER_ICON = <ThemedHandoff size={18} uniProps={mutedColor} />;

type ExportStep = "choose" | "review";

function LinkCopiedNotice({ state }: { state: BundleFormState }) {
  const { t } = useTranslation();
  if (state.exportKind !== "link" || !state.link.copied) return null;
  return (
    <Text style={styles.footerText} testID="session-link-copied">
      {t("sessionLinks.copied", { defaultValue: "Link copied." })}
    </Text>
  );
}

function preparationNote(state: BundleFormState): string | null {
  if (!state.agentId) return "Choose a conversation to preview";
  if (state.pending !== "read") return null;
  if (state.exportKind === "transcript") return "Reading the conversation from this computer";
  if (!state.summaryProgress) return "Reading the full available conversation history";
  return `Summarizing history: ${state.summaryProgress.completed} of ${state.summaryProgress.total} tasks complete`;
}

function preparationLabel(state: BundleFormState): string {
  if (state.exportKind === "summary")
    return state.pending === "read" ? "Generating..." : "Generate handoff";
  return state.pending === "read" ? "Reading..." : "Preview export";
}

function exportReviewNote(state: BundleFormState): string {
  if (state.errorSource === "copy") return "Nothing was copied. See the message above";
  if (state.exportKind === "summary") return "Review the summary before copying";
  if (!state.selected.length) return "No transcript entries selected";
  return `${state.selected.length} ${state.selected.length === 1 ? "entry" : "entries"} selected`;
}

/** Index into the active mode's steps; past the end once the export is copied. */
function stepIndex(state: BundleFormState, exportStep: ExportStep) {
  if (state.mode === "export") {
    if (exportStep === "choose") return 0;
    return state.copied ? EXPORT_STEPS.length : 1;
  }
  if (state.imported) return 2;
  return state.preview ? 1 : 0;
}

/**
 * The single next action for the current step, the way back when there is one,
 * and why the next action is unavailable when it is.
 */
function Footer({
  model,
  state,
  exportStep,
  onReview,
  onBack,
  size,
}: {
  model: SessionBundleForm;
  state: BundleFormState;
  exportStep: ExportStep;
  onReview: () => void;
  onBack: () => void;
  size: "sm" | "md";
}) {
  let note: string | null = null;
  let action = null;
  let back = null;
  if (state.mode === "export" && exportStep === "choose") {
    note = preparationNote(state);
    // A retained preview for the same choice returns to it without reading again.
    action = state.bundle ? (
      <Button
        variant="default"
        size={size}
        disabled={state.busy}
        onPress={onReview}
        testID="session-bundle-continue"
      >
        Continue
      </Button>
    ) : (
      <Button
        variant="default"
        size={size}
        disabled={!state.agentId || state.busy}
        loading={state.pending === "read"}
        onPress={onReview}
        testID="session-bundle-prepare"
      >
        {preparationLabel(state)}
      </Button>
    );
  } else if (state.mode === "export") {
    note = exportReviewNote(state);
    back = (
      <Button
        variant="outline"
        size={size}
        disabled={state.busy}
        onPress={onBack}
        testID="session-bundle-change"
      >
        Back
      </Button>
    );
    action =
      state.exportKind === "link" ? (
        <LinkFooterAction
          model={model.link}
          state={state.link}
          size={size}
          disabled={state.busy || !state.selected.length}
        />
      ) : (
        <Button
          variant="default"
          size={size}
          disabled={state.busy}
          loading={state.pending === "copy"}
          onPress={model.exportPreview}
          testID="session-bundle-export"
        >
          {state.pending === "copy" ? "Copying..." : "Copy to clipboard"}
        </Button>
      );
  } else if (!state.preview) {
    if (!state.raw.trim()) note = "Paste JSON to continue";
    action = (
      <Button
        variant="default"
        size={size}
        disabled={!state.raw.trim()}
        onPress={model.previewImport}
        testID="session-bundle-validate"
      >
        Preview reference
      </Button>
    );
  } else if (!state.imported) {
    note = "Opens for review only. Nothing runs or is applied";
    back = (
      <Button variant="outline" size={size} onPress={model.editImport} testID="session-bundle-edit">
        Edit JSON
      </Button>
    );
    action = (
      <Button
        variant="default"
        size={size}
        onPress={model.importReference}
        testID="session-bundle-import"
      >
        Open reference
      </Button>
    );
  } else {
    note = "Closing this sheet discards the reference";
    action = (
      <Button variant="outline" size={size} onPress={onBack} testID="session-bundle-another">
        Open another
      </Button>
    );
  }

  const copied = state.mode === "export" && state.copied;
  return (
    <View style={styles.footer}>
      <View style={styles.footerNote} accessibilityLiveRegion="polite">
        <LinkCopiedNotice state={state} />
        {copied ? (
          <>
            <ThemedSuccess size={14} uniProps={successColor} />
            <Text style={[styles.footerText, styles.success]} testID="session-bundle-copied">
              Copied. Send it to the reviewer to open with Import reference.
            </Text>
          </>
        ) : null}
        {!copied && note ? <Text style={styles.footerText}>{note}</Text> : null}
      </View>
      <View style={styles.footerActions}>
        {back}
        {action}
      </View>
    </View>
  );
}

export function SessionBundleSheet({
  client,
  workspaceId,
  onClose,
  sharing = null,
  knowledge = null,
}: {
  client: SessionBundleClient | null;
  workspaceId: string;
  onClose: () => void;
  sharing?: SessionLinkDependencies | null;
  knowledge?: BundleKnowledgeDependencies | null;
}) {
  const { model, state } = useSessionBundleForm(client, workspaceId, sharing);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  // Review shows only once a preview exists; until then (reading, or a failed read)
  // the person stays on Choose with its progress or error.
  const [requestedStep, setRequestedStep] = useState<ExportStep>("choose");
  const exportStep: ExportStep = requestedStep === "review" && state.bundle ? "review" : "choose";
  // The summary reads the exact preview string, so it describes what will be copied or opened.
  const review = useMemo(() => reviewSessionBundle(state.preview), [state.preview]);

  const toReview = useCallback(() => {
    setRequestedStep("review");
    if (!state.bundle) void model.prepareExport();
  }, [model, state.bundle]);
  const back = useCallback(() => {
    if (state.mode === "export") setRequestedStep("choose");
    // Leaves the opened reference for an empty paste field; the reference was transient.
    else model.setMode("import");
  }, [model, state.mode]);
  const setMode = useCallback(
    (mode: BundleFormState["mode"]) => {
      setRequestedStep("choose");
      model.setMode(mode);
    },
    [model],
  );

  const header = useMemo(
    () => ({
      title: "Session handoff",
      leading: HEADER_ICON,
      subtitle: (
        // Wraps rather than truncating so enlarged interface text keeps the whole purpose.
        <Text style={styles.subtitle}>
          Share the context and next steps for continuing this work
        </Text>
      ),
    }),
    [],
  );
  const footer = useMemo(
    () => (
      <Footer
        model={model}
        state={state}
        exportStep={exportStep}
        onReview={toReview}
        onBack={back}
        size={size}
      />
    ),
    [model, state, exportStep, toReview, back, size],
  );
  return (
    <AdaptiveModalSheet
      webOverlay
      visible
      onClose={onClose}
      header={header}
      snapPoints={SNAP_POINTS}
      desktopMaxWidth={720}
      desktopHeight="85%"
      testID="session-bundle-sheet"
      footer={footer}
    >
      <View style={styles.body}>
        <View style={styles.nav}>
          <SegmentedControl
            size={size}
            value={state.mode}
            onValueChange={setMode}
            options={MODES}
            style={styles.modeControl}
          />
          <BundleSteps
            steps={state.mode === "export" ? EXPORT_STEPS : IMPORT_STEPS}
            current={stepIndex(state, exportStep)}
          />
        </View>
        <View>
          {state.mode === "export" ? (
            <ExportPanel
              model={model}
              state={state}
              review={review}
              step={exportStep}
              size={size}
            />
          ) : (
            <ImportPanel model={model} state={state} review={review} size={size} />
          )}
          {state.mode === "export" &&
          exportStep === "review" &&
          state.bundle &&
          state.exportKind !== "link" ? (
            <BundleKnowledgeExport
              key={`${state.agentId}:${state.exportKind}`}
              deps={knowledge}
              model={model}
              state={state}
              size={size}
            />
          ) : null}
          {state.mode === "import" && state.preview && state.bundle?.version === 2 ? (
            <BundleKnowledgeImport key={state.preview} deps={knowledge} state={state} size={size} />
          ) : null}
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  body: { gap: theme.spacing[6] },
  // Mode and progress share one row on wide sheets and stack on a phone.
  nav: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    paddingBottom: theme.spacing[4],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modeControl: {
    backgroundColor: theme.colors.surface2,
    padding: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
    flexWrap: "wrap",
    maxWidth: "100%",
  },
  footer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[3],
  },
  footerNote: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    gap: theme.spacing[2],
  },
  footerActions: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
    gap: theme.spacing[2],
  },
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  footerText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  success: { color: theme.colors.foreground },
}));
