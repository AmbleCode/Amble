import type { DesignContextSelection } from "@/features/knowledge-and-memory/design-context";
import { ReviewPresetsPanel, type ProjectReviewClient } from "@/features/review/review-presets";
import type { ReviewCheckReceipt } from "@getpaseo/protocol/project-review";
import { AgentEngineeringRuntime } from "@/features/agent-learning/agent-engineering-runtime";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import AppWindow from "lucide-react-native/icons/app-window";
import Code2 from "lucide-react-native/icons/code-xml";
import Download from "lucide-react-native/icons/download";
import FileDiff from "lucide-react-native/icons/file-diff";
import FlaskConical from "lucide-react-native/icons/flask-conical";
import History from "lucide-react-native/icons/rotate-ccw-clock";
import Image from "lucide-react-native/icons/image";
import RefreshCw from "lucide-react-native/icons/refresh-cw";
import ShieldCheck from "lucide-react-native/icons/shield-check";
import Terminal from "lucide-react-native/icons/terminal";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { AttachmentLightbox, type ImageLightboxSource } from "@/components/attachment-lightbox";
import { useIsCompactFormFactor } from "@/constants/layout";
import { getAttachmentStore } from "@/attachments/store";
import {
  createReviewCapture,
  type ReviewClient,
  type ReviewScope,
  type ReviewSnapshot,
  type ReviewScreenshot,
} from "./model";
import { buildReviewArchive } from "./archive";
import { saveReviewArchive } from "./export";
import { ReviewImages, retainImageSelection } from "./images";
import { ReviewChangedFiles, ReviewPreviewResults } from "./results";
import { CaptureProgress } from "./capture-progress";
import { ReviewSection } from "./section";
import { styles } from "./styles";
import { NativeReviewPanel, type NativeReviewFindingsProps } from "@/features/review/native-review";
import { NativeReviewReportSchema } from "@getpaseo/protocol/provider-workbench";
import { useSessionStore } from "@/stores/session-store";
import { ReviewTestEvidence, useReviewTestEvidence } from "./test-evidence";
import { ReviewPreviewErrors } from "./preview-errors";
import { ReviewConversationFiles } from "./next-steps";
import type { ReviewConversationTarget } from "./workspace-entry";
import type { WorkspaceFileOpenRequest } from "@/workspace/file-open";
import { useTestEvidenceStore, testEvidenceKey } from "@/features/verification/project-tests";
import {
  historicalVerificationChecklist,
  useVerificationRunHistory,
  VerificationRunHistory,
  type VerificationHistoryContext,
  type VerificationRunJournal,
} from "@/features/verification/verification-runs";

export interface ReviewPacketSheetProps {
  client: ReviewClient | null;
  scope: ReviewScope;
  visible: boolean;
  onClose(): void;
  screenshots: readonly ReviewScreenshot[];
  onRepair?: (text: string) => Promise<void>;
  onReviewChanges?: () => void;
  onTryApp?: () => void;
  conversation?: ReviewConversationTarget | null;
  onOpenReviewFile?: (request: WorkspaceFileOpenRequest) => void;
  onOpenReviewCommit?: (sha: string) => void;
  verificationContext?: VerificationHistoryContext;
  verificationJournal?: VerificationRunJournal;
}
export function ReviewPacketSheet(props: ReviewPacketSheetProps) {
  return (
    <ScopedReview
      key={JSON.stringify([props.scope.serverId, props.scope.cwd, props.scope.workspaceId])}
      {...props}
    />
  );
}
function ScopedReview({
  client,
  scope,
  visible,
  onClose,
  screenshots,
  onRepair,
  conversation,
  onOpenReviewFile,
  onOpenReviewCommit,
  verificationContext,
  verificationJournal,
}: ReviewPacketSheetProps) {
  const { t } = useTranslation();
  const addReviewPolicy = useCallback(
    async (selection: DesignContextSelection) => {
      await onRepair?.(selection.text);
    },
    [onRepair],
  );
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { serverId, cwd, workspaceId, project, computer } = scope;
  const projectId = useSessionStore(
    (state) => state.sessions[serverId]?.workspaces.get(workspaceId)?.projectId ?? null,
  );
  const latest = useTestEvidenceStore((state) => state.records[testEvidenceKey(scope)]);
  const history = useVerificationRunHistory(
    client,
    scope,
    visible,
    verificationContext,
    latest?.result?.finishedAt ? undefined : latest?.run.runId,
    verificationJournal,
  );
  const testState = useReviewTestEvidence(client, scope, visible, history);
  const [checklist, setChecklist] = useState<readonly ReviewCheckReceipt[]>([]);
  const [snapshot, setSnapshot] = useState<ReviewSnapshot | null>(null);
  const [pending, setPending] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notes, setNotes] = useState("");
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [feedback, setFeedback] = useState<"failed" | "exported" | null>(null);
  const [preview, setPreview] = useState<ImageLightboxSource | null>(null);
  const generation = useRef(0);
  const exportPending = useRef(false);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const capture = useMemo(
    () =>
      client
        ? createReviewCapture(client, { serverId, cwd, workspaceId, project, computer })
        : null,
    [client, serverId, cwd, workspaceId, project, computer],
  );
  useEffect(() => {
    capture?.activate();
    invalidate();
    setSnapshot(null);
    setPending(false);
    setExporting(false);
    setFeedback(null);
    exportPending.current = false;
    return () => {
      invalidate();
      capture?.dispose();
    };
  }, [capture, visible, invalidate]);
  useEffect(() => {
    if (!visible) setPreview(null);
  }, [visible]);
  useEffect(() => {
    setSelected((previous) => retainImageSelection(previous, screenshots));
  }, [screenshots]);
  const prepare = useCallback(async () => {
    if (!capture || pending || exporting || !visible) return;
    const current = generation.current;
    setPending(true);
    setFeedback(null);
    try {
      const result = await capture.capture();
      if (current === generation.current && result) setSnapshot(result);
    } finally {
      if (current === generation.current) setPending(false);
    }
  }, [capture, pending, exporting, visible]);
  const exportPacket = useCallback(async () => {
    if (!snapshot || pending || exportPending.current || !visible) return;
    exportPending.current = true;
    setExporting(true);
    setFeedback(null);
    const current = generation.current;
    const isActive = () => current === generation.current;
    try {
      const bytes = await buildReviewArchive({
        snapshot: {
          ...snapshot,
          testEvidence: testState.evidence,
          verificationChecklist: historicalVerificationChecklist(checklist),
          limits:
            "HTTP preview checks, reported project tests and scoped redacted local Electron console observations are separate evidence. Test counts remain unknown without a supported structured reporter. Content freshness and observations are timestamped and bounded; empty console evidence does not verify app health. Other preview surfaces are unavailable. No source hunks or access invitation are included.",
        },
        notes,
        screenshots: screenshots.filter((image) => selected.includes(image.id)),
        isActive,
        readImage: async (metadata) =>
          (await getAttachmentStore()).encodeBase64({ attachment: metadata }),
      });
      if (isActive()) {
        await saveReviewArchive(bytes, isActive);
        if (isActive()) setFeedback("exported");
      }
    } catch {
      if (isActive()) setFeedback("failed");
    } finally {
      if (isActive()) {
        exportPending.current = false;
        setExporting(false);
      }
    }
  }, [snapshot, pending, notes, screenshots, selected, visible, testState.evidence, checklist]);
  const toggleImage = useCallback(
    (id: string) =>
      setSelected((previous) => {
        if (previous.includes(id)) return previous.filter((selectedId) => selectedId !== id);
        if (previous.length >= 8) return previous;
        return [...previous, id];
      }),
    [],
  );
  const closePreview = useCallback(() => setPreview(null), []);
  const pressPrepare = useCallback(() => {
    void prepare();
  }, [prepare]);
  const pressExport = useCallback(() => {
    void exportPacket();
  }, [exportPacket]);
  const header = useMemo(
    () => ({
      title: t("reviewPacket.reviewResult", { defaultValue: "Review result" }),
      subtitle: <Text style={styles.body}>{t("reviewPacket.scope", { project, computer })}</Text>,
    }),
    [t, project, computer],
  );
  let prepareKey = "reviewPacket.prepare";
  if (snapshot) prepareKey = "reviewPacket.refresh";
  if (pending) prepareKey = "reviewPacket.checking";
  const busy = pending || exporting;

  const closeImageOnFold = useCallback((open: boolean) => {
    if (!open) setPreview(null);
  }, []);
  const captured = Boolean(snapshot);
  const footer = useMemo(
    () => (
      <ReviewFooter
        exporting={exporting}
        pending={pending}
        feedback={feedback}
        size={size}
        onExport={pressExport}
      />
    ),
    [exporting, pending, feedback, size, pressExport],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      desktopMaxWidth={880}
      testID="review-packet-sheet"
      footer={captured ? footer : undefined}
    >
      <View style={styles.content}>
        {!client ? <Text style={styles.body}>{t("reviewPacket.unavailable")}</Text> : null}
        <View style={styles.statusRow} testID="review-packet-capture-toolbar">
          <Text style={[styles.body, styles.captureStatus]} accessibilityLiveRegion="polite">
            {captureStatus(snapshot, pending, t)}
          </Text>
          <Tooltip enabledOnDesktop={visible}>
            <TooltipTrigger asChild>
              <Button
                size={size}
                variant={snapshot ? "outline" : "default"}
                leftIcon={RefreshCw}
                disabled={!client || busy}
                onPress={pressPrepare}
                accessibilityHint={t("reviewPacket.captureHint")}
                testID="review-packet-capture"
              >
                {t(prepareKey)}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom" testID="review-packet-capture-help">
              <Text style={styles.body}>{t("reviewPacket.captureHint")}</Text>
            </TooltipContent>
          </Tooltip>
        </View>
        {pending ? <CaptureProgress label={t("reviewPacket.checking")} /> : null}
        <SettingsSection title={t("reviewPacket.results", { defaultValue: "Results" })} flush>
          <View style={styles.group}>
            {projectId &&
            conversation?.serverId === serverId &&
            conversation.workspaceId === workspaceId ? (
              <ReviewSection
                title="Run evidence"
                summary="Request, source, verification and provider evidence"
                testID="review-run-evidence-section"
                icon={History}
                visible={visible}
                size={size}
              >
                {(open) => (
                  <AgentEngineeringRuntime
                    serverId={serverId}
                    projectId={projectId}
                    workspaceId={workspaceId}
                    agentId={conversation.agentId}
                    cwd={cwd}
                    active={visible && open && !busy}
                  />
                )}
              </ReviewSection>
            ) : null}
            <ReviewCheckSections
              snapshot={snapshot}
              testState={testState}
              size={size}
              visible={visible}
              busy={busy}
              connected={Boolean(client)}
              onRepair={onRepair}
            />
          </View>
        </SettingsSection>
        <SettingsSection
          title={t("reviewPacket.codeReview", { defaultValue: "Code review" })}
          flush
        >
          <View style={styles.group}>
            <ReviewSection
              title={t("reviewPresets.baseTitle", { defaultValue: "Review policy and checks" })}
              summary={t("reviewPresets.defaultBaseSummary", {
                defaultValue: "Default remote base policy | explicit preview and checks",
              })}
              testID="review-policy-section"
              icon={ShieldCheck}
              visible={visible}
              size={size}
            >
              {(open) => (
                <ReviewPresetsPanel
                  client={
                    client?.projectReview ? (client as ReviewClient & ProjectReviewClient) : null
                  }
                  cwd={cwd}
                  workspaceId={workspaceId}
                  active={visible && open && !busy}
                  source="base"
                  applying={busy}
                  onUse={onRepair ? addReviewPolicy : undefined}
                  onEvidenceChange={setChecklist}
                />
              )}
            </ReviewSection>
            <ScopedNativeReview
              client={client}
              scope={scope}
              conversation={conversation}
              visible={visible}
              busy={busy}
              isCurrent={history.current}
              onStarted={onClose}
              onDraftFix={onRepair}
              onOpenReviewFile={onOpenReviewFile}
              onOpenReviewCommit={onOpenReviewCommit}
              size={size}
            />
          </View>
        </SettingsSection>
        <SettingsSection title={t("reviewPacket.evidence", { defaultValue: "Evidence" })} flush>
          <View style={styles.group}>
            <ReviewAdditionsSection
              screenshots={screenshots}
              selected={selected}
              notes={notes}
              visible={visible}
              exporting={exporting}
              size={size}
              onToggleImage={toggleImage}
              onPreview={setPreview}
              onNotesChange={setNotes}
              onOpenChange={closeImageOnFold}
            />
            <ReviewHistorySection
              history={history}
              selected={selected}
              visible={visible}
              busy={busy}
              size={size}
            />
            <ReviewConversationFiles
              conversation={conversation}
              scope={scope}
              visible={visible}
              disabled={busy || !client}
              onOpenReviewFile={onOpenReviewFile}
            />
          </View>
        </SettingsSection>
      </View>
      <AttachmentLightbox source={visible ? preview : null} onClose={closePreview} />
    </AdaptiveModalSheet>
  );
}
interface ScopedNativeReviewProps {
  onOpenReviewCommit?: ReviewPacketSheetProps["onOpenReviewCommit"];
  onDraftFix?: ReviewPacketSheetProps["onRepair"];
  onOpenReviewFile?: ReviewPacketSheetProps["onOpenReviewFile"];
  client: ReviewPacketSheetProps["client"];
  scope: ReviewScope;
  conversation: ReviewPacketSheetProps["conversation"];
  visible: boolean;
  busy: boolean;
  isCurrent(): boolean;
  onStarted(): void;
  size: ReviewControlSize;
}
const nativeReportStateLabels = {
  running: "Running",
  reported: "Reported",
  unstructured: "Unstructured report",
  unavailable: "Unavailable",
} as const;
function ScopedNativeReview({
  client,
  scope,
  conversation,
  visible,
  busy,
  isCurrent,
  onStarted,
  size,
  onDraftFix,
  onOpenReviewFile,
  onOpenReviewCommit,
}: ScopedNativeReviewProps) {
  const { serverId, cwd, workspaceId } = scope;
  const { t } = useTranslation();
  const agentId = conversation?.agentId;
  const rawReport = useSessionStore((state) =>
    agentId
      ? state.sessions[serverId]?.agents.get(agentId)?.runtimeInfo?.extra?.["lyre.nativeReview"]
      : undefined,
  );
  const report = useMemo(() => NativeReviewReportSchema.safeParse(rawReport), [rawReport]);
  const openFinding = useCallback<NonNullable<NativeReviewFindingsProps["onOpenFinding"]>>(
    (finding, reviewed) => {
      if (!isCurrent()) return;
      if (reviewed.target.type === "commit") {
        if (!onOpenReviewCommit) return;
        onOpenReviewCommit(reviewed.target.sha);
        onStarted();
        return;
      }
      if (!onOpenReviewFile) return;
      onOpenReviewFile({
        location: { path: finding.path, lineStart: finding.line, lineEnd: finding.endLine },
        disposition: "preferred",
      });
      onStarted();
    },
    [isCurrent, onOpenReviewFile, onOpenReviewCommit, onStarted],
  );
  let summary = t("reviewPacket.nativeNotReported", { defaultValue: "No reported review" });
  if (
    !client?.nativeReview ||
    !conversation ||
    conversation.serverId !== serverId ||
    conversation.workspaceId !== workspaceId
  ) {
    summary = t("reviewPacket.notAvailable", { defaultValue: "Unavailable" });
  }
  if (report.success) {
    summary = `${report.data.provider} · ${t(`reviewPacket.nativeState.${report.data.state}`, { defaultValue: nativeReportStateLabels[report.data.state] })}`;
    if (report.data.state === "reported")
      summary += ` · ${t("reviewPacket.nativeFindings", { defaultValue: "{{count}} findings", defaultValue_one: "{{count}} finding", count: report.data.findings.length })}`;
  }
  return (
    <ReviewSection
      title={t("reviewPacket.nativeReview", { defaultValue: "Native review" })}
      summary={summary}
      icon={Code2}
      attentionKey={report.success ? JSON.stringify(report.data) : undefined}
      testID="review-section-native"
      size={size}
      visible={visible}
    >
      {(open) => (
        <NativeReviewPanel
          key={conversation?.agentId ?? "none"}
          client={
            client?.nativeReview
              ? (client as ReviewClient & Required<Pick<ReviewClient, "nativeReview">>)
              : null
          }
          report={report.success ? report.data : undefined}
          onDraftFix={onDraftFix}
          onOpenFinding={
            report.success &&
            (report.data.target.type === "commit" ? onOpenReviewCommit : onOpenReviewFile)
              ? openFinding
              : undefined
          }
          agentId={conversation?.agentId ?? null}
          workspaceId={workspaceId}
          cwd={cwd}
          active={
            visible &&
            open &&
            Boolean(client) &&
            !busy &&
            conversation?.serverId === serverId &&
            conversation?.workspaceId === workspaceId
          }
          isCurrent={isCurrent}
          onStarted={onStarted}
          size={size}
        />
      )}
    </ReviewSection>
  );
}

type ReviewTranslate = ReturnType<typeof useTranslation>["t"];
type ReviewControlSize = "sm" | "md";
type ReviewTestState = ReturnType<typeof useReviewTestEvidence>;
type ReviewHistoryState = ReturnType<typeof useVerificationRunHistory>;

function captureStatus(
  snapshot: ReviewSnapshot | null,
  pending: boolean,
  t: ReviewTranslate,
): string {
  if (pending) return t("reviewPacket.checking");
  if (snapshot)
    return t("reviewPacket.captured", { time: new Date(snapshot.capturedAt).toLocaleString() });
  return t("reviewPacket.notCaptured", { defaultValue: "Not captured" });
}

function previewAttentionKey(snapshot: ReviewSnapshot | null): string | undefined {
  if (!snapshot) return undefined;
  if (
    snapshot.unavailable.includes("PREVIEW_CHECKS_UNAVAILABLE") ||
    snapshot.checks.some((check) => check.code !== "HTTP_OK")
  )
    return snapshot.capturedAt;
  return undefined;
}

function testAttentionKey(state: ReviewTestState): string | undefined {
  const result = state.evidence?.result;
  if (state.error) return `error:${result?.runId ?? "pending"}`;
  if (result?.status === "failed" || result?.status === "cancelled")
    return `${result.runId}:${result.status}`;
  return undefined;
}

function ReviewCheckSections({
  snapshot,
  testState,
  size,
  visible,
  busy,
  connected,
  onRepair,
}: {
  snapshot: ReviewSnapshot | null;
  testState: ReviewTestState;
  size: ReviewControlSize;
  visible: boolean;
  busy: boolean;
  connected: boolean;
  onRepair?: ReviewPacketSheetProps["onRepair"];
}) {
  const { t } = useTranslation();
  const uncaptured = t("reviewPacket.notCaptured", { defaultValue: "Not captured" });
  const observationCount =
    snapshot?.previewErrors?.sources.reduce(
      (count, source) => count + source.observations.length,
      0,
    ) ?? 0;
  const previewStatus = useMemo(() => {
    if (
      !snapshot ||
      snapshot.unavailable.includes("PREVIEW_CHECKS_UNAVAILABLE") ||
      snapshot.checks.length !== 1 ||
      !snapshot.checks[0]?.httpStatus
    )
      return undefined;
    return (
      <StatusBadge
        label={`HTTP ${snapshot.checks[0].httpStatus}`}
        variant={snapshot.checks[0].code === "HTTP_OK" ? "success" : "warning"}
      />
    );
  }, [snapshot]);
  return (
    <>
      <ReviewSection
        title={t("reviewPacket.preview", { defaultValue: "Preview" })}
        icon={AppWindow}
        summary={`${captureSummary(snapshot, "preview", t)}${snapshot ? ` · ${t("reviewPacket.httpResponseOnly", { defaultValue: "HTTP response only" })}` : ""}`}
        status={previewStatus}
        attentionKey={previewAttentionKey(snapshot)}
        size={size}
        visible={visible}
        testID="review-section-preview"
      >
        {() =>
          snapshot ? (
            <ReviewPreviewResults snapshot={snapshot} />
          ) : (
            <Text style={styles.body}>{uncaptured}</Text>
          )
        }
      </ReviewSection>
      <ReviewSection
        title={t("reviewPacket.tests", { defaultValue: "Tests" })}
        icon={FlaskConical}
        summary={testSummary(testState, t)}
        attentionKey={testAttentionKey(testState)}
        size={size}
        visible={visible}
        testID="review-section-tests"
      >
        {(open) => (
          <ReviewTestEvidence
            state={testState}
            onRepair={onRepair}
            disabled={busy || !visible || !open}
            showHeading={false}
          />
        )}
      </ReviewSection>
      <ReviewSection
        title={t("reviewPacket.console", { defaultValue: "Console" })}
        icon={Terminal}
        summary={consoleSummary(snapshot, observationCount, t)}
        attentionKey={observationCount > 0 ? snapshot?.previewErrors?.capturedAt : undefined}
        size={size}
        visible={visible}
        testID="review-section-console"
      >
        {(open) => (
          <ReviewConsoleSection
            snapshot={snapshot}
            onRepair={onRepair}
            visible={visible && open}
            disabled={busy || !connected || !open}
          />
        )}
      </ReviewSection>
      <ReviewSection
        title={t("reviewPacket.fileResults", { defaultValue: "Changed files" })}
        icon={FileDiff}
        initialExpanded={size === "sm"}
        summary={captureSummary(snapshot, "files", t)}
        attentionKey={
          snapshot?.unavailable.includes("CHANGED_FILES_UNAVAILABLE")
            ? snapshot.capturedAt
            : undefined
        }
        size={size}
        visible={visible}
        testID="review-section-files"
      >
        {() =>
          snapshot ? (
            <ReviewChangedFiles snapshot={snapshot} />
          ) : (
            <Text style={styles.body}>{uncaptured}</Text>
          )
        }
      </ReviewSection>
    </>
  );
}

function ReviewAdditionsSection({
  screenshots,
  selected,
  notes,
  visible,
  exporting,
  size,
  onToggleImage,
  onPreview,
  onNotesChange,
  onOpenChange,
}: {
  screenshots: readonly ReviewScreenshot[];
  selected: readonly string[];
  notes: string;
  visible: boolean;
  exporting: boolean;
  size: ReviewControlSize;
  onToggleImage(id: string): void;
  onPreview(source: ImageLightboxSource | null): void;
  onNotesChange(text: string): void;
  onOpenChange(open: boolean): void;
}) {
  const { t } = useTranslation();
  return (
    <ReviewSection
      title={t("reviewPacket.addToReview", { defaultValue: "Screenshots & notes" })}
      icon={Image}
      initialExpanded={size === "sm"}
      summary={`${t("reviewPacket.selectedImages", { defaultValue: "{{count}} selected", count: selected.length })}${notes.trim() ? ` · ${t("reviewPacket.notesAdded", { defaultValue: "Notes added" })}` : ""}`}
      onOpenChange={onOpenChange}
      size={size}
      visible={visible}
      testID="review-section-additions"
    >
      {(open) => (
        <>
          <ReviewImages
            images={screenshots}
            selected={selected}
            visible={visible && open}
            exporting={exporting}
            onToggle={onToggleImage}
            onPreview={onPreview}
            showHeading={false}
          />
          <Field label={t("reviewPacket.notes")}>
            <FormTextInput
              initialValue={notes}
              onChangeText={onNotesChange}
              editable={!exporting}
              maxLength={8000}
              multiline
              placeholder={t("reviewPacket.notesPlaceholder")}
              accessibilityLabel={t("reviewPacket.notes")}
              testID="review-packet-notes"
            />
          </Field>
        </>
      )}
    </ReviewSection>
  );
}

function ReviewHistorySection({
  history,
  selected,
  visible,
  busy,
  size,
}: {
  history: ReviewHistoryState;
  selected: readonly string[];
  visible: boolean;
  busy: boolean;
  size: ReviewControlSize;
}) {
  const { t } = useTranslation();
  return (
    <ReviewSection
      title={t("reviewPacket.savedTests", { defaultValue: "Saved tests" })}
      icon={History}
      summary={historySummary(history, t)}
      attentionKey={
        history.saveFailed || history.status === "denied" || history.status === "unavailable"
          ? `history:${history.status}:${history.saveFailed}`
          : undefined
      }
      size={size}
      visible={visible}
      testID="review-section-history"
    >
      {(open) => (
        <VerificationRunHistory
          history={history}
          selectedScreenshotIds={selected}
          disabled={busy || !visible || !open}
        />
      )}
    </ReviewSection>
  );
}

function ReviewFooter({
  exporting,
  pending,
  feedback,
  size,
  onExport,
}: {
  exporting: boolean;
  pending: boolean;
  feedback: "failed" | "exported" | null;
  size: ReviewControlSize;
  onExport(): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.footer} testID="review-packet-footer">
      {feedback ? (
        <Text
          style={styles.body}
          accessibilityLiveRegion="polite"
          testID="review-packet-export-feedback"
        >
          {t(`reviewPacket.${feedback}`)}
        </Text>
      ) : null}
      <View style={[styles.footerActions, size === "md" && styles.footerCompact]}>
        <Button
          size={size}
          variant="default"
          leftIcon={Download}
          style={size === "md" ? styles.footerExport : undefined}
          disabled={exporting || pending}
          onPress={onExport}
          testID="review-packet-export"
        >
          {exporting
            ? t("reviewPacket.exporting")
            : t("reviewPacket.exportReviewZip", { defaultValue: "Export review ZIP" })}
        </Button>
      </View>
    </View>
  );
}

function captureSummary(
  snapshot: ReviewSnapshot | null,
  kind: "preview" | "files",
  t: ReviewTranslate,
): string {
  if (!snapshot) return t("reviewPacket.notCaptured", { defaultValue: "Not captured" });
  const unavailable =
    kind === "preview" ? "PREVIEW_CHECKS_UNAVAILABLE" : "CHANGED_FILES_UNAVAILABLE";
  if (snapshot.unavailable.includes(unavailable))
    return t("reviewPacket.notAvailable", { defaultValue: "Unavailable" });
  return kind === "preview"
    ? t("reviewPacket.checkCount", {
        defaultValue: "{{count}} checks",
        defaultValue_one: "{{count}} check",
        count: snapshot.checks.length,
      })
    : t("reviewPacket.fileCount", {
        defaultValue: "{{count}} files",
        defaultValue_one: "{{count}} file",
        count: snapshot.files.length,
      });
}

function testSummary(state: ReturnType<typeof useReviewTestEvidence>, t: ReviewTranslate): string {
  const evidence = state.evidence;
  if (!evidence) return t("reviewPacket.noRun", { defaultValue: "No reported run" });
  const { result } = evidence;
  return `${result.status} · ${state.historical ? "historical" : evidence.freshness}${result.selection ? ` · ${result.selection}` : ""}`;
}

function consoleSummary(
  snapshot: ReviewSnapshot | null,
  count: number,
  t: ReviewTranslate,
): string {
  if (!snapshot) return t("reviewPacket.notCaptured", { defaultValue: "Not captured" });
  const evidence = snapshot.previewErrors;
  if (
    !evidence?.sources.length ||
    evidence.sources.every((source) => source.availability === "unavailable")
  )
    return t("reviewPacket.notAvailable", { defaultValue: "Unavailable" });
  if (evidence.sources.some((source) => source.availability !== "available"))
    return t("reviewPacket.historicalObservations", {
      defaultValue: "Historical / partial · {{count}} observations",
      defaultValue_one: "Historical / partial · {{count}} observation",
      count,
    });
  return t("reviewPacket.observationCount", {
    defaultValue: "{{count}} observations",
    defaultValue_one: "{{count}} observation",
    count,
  });
}

function historySummary(
  history: ReturnType<typeof useVerificationRunHistory>,
  t: ReviewTranslate,
): string {
  if (history.status !== "ready") return history.status;
  if (!history.selected)
    return t("reviewPacket.savedCount", {
      defaultValue: "{{count}} saved",
      count: history.entries.length,
    });
  const file = history.selected.result?.selection;
  return `${t("reviewPacket.selectedRun", { defaultValue: "Selected for review" })}${file ? ` · ${file}` : ""}`;
}

function ReviewConsoleSection({
  snapshot,
  onRepair,
  visible,
  disabled,
}: {
  snapshot: ReviewSnapshot | null;
  onRepair?: ReviewPacketSheetProps["onRepair"];
  visible: boolean;
  disabled: boolean;
}) {
  return (
    <ReviewPreviewErrors
      evidence={snapshot?.previewErrors ?? null}
      onRepair={onRepair}
      visible={visible}
      disabled={disabled}
      showHeading={false}
    />
  );
}
