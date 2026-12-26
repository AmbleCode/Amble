// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { OrchestrationModelRef } from "@getpaseo/protocol/messages";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useHosts } from "@/runtime/host-runtime";
import { OrchestrateErrorBoundary } from "./error-boundary";
import { OrchestrateLocalPanel } from "./local-panel";
import { OrchestrateModePicker, type OrchestrateModeOption } from "./mode-picker";
import { useOrchestrateMode } from "./mode-selection";
import { CrossHostRunPanel, RemoteAgentPanel } from "./panels";
import { ORCHESTRATE_MODE_IDS, type OrchestrateFooter, type OrchestrateLocalRun } from "./types";

export interface OrchestrateSheetProps {
  primaryServerId: string;
  agentId: string | null;
  workspaceId?: string | null;
  /** The message box's model, so a chat with no agent yet can still plan. */
  draftModel?: OrchestrationModelRef | null;
  /** Composer text at the moment the sheet opened. Mount a fresh sheet per opening. */
  initialTask?: string;
  /**
   * How many attachments the chat holds. The sheet is modal, so it cannot rely
   * on the person seeing the composer's own chips: it says whether the chosen
   * mode carries them, and modes that cannot refuse the run.
   */
  attachmentCount?: number;
  /** Existing composer tray; storage, previews and draft edits retain their owner. */
  attachmentContent?: ReactNode;
  onClose: () => void;
  /** Mode 1 hands its run back here; the composer owns the submission path. */
  onStartLocalRun: (run: OrchestrateLocalRun) => void;
  /**
   * Mode 3's real catalog state belongs to the remote-models owner. Without a
   * reason the row is offered, and the panel inside shows the actual recovery.
   */
  remoteUnavailableReason?: string | null;
  eligibleServerIds?: readonly string[];
}

const TASK_PLACEHOLDERS = {
  local: "orchestrate.task.local",
  "cross-host": "orchestrate.task.crossHost",
  "remote-agent": "orchestrate.task.remoteAgent",
} as const;

const MODE_TITLES = {
  local: "orchestrate.mode.local.title",
  "cross-host": "orchestrate.mode.crossHost.title",
  "remote-agent": "orchestrate.mode.remoteAgent.title",
} as const;

const MODE_DESCRIPTIONS = {
  local: "orchestrate.mode.local.description",
  "cross-host": "orchestrate.mode.crossHost.description",
  "remote-agent": "orchestrate.mode.remoteAgent.description",
} as const;

const TASK_TEST_ID = "orchestrate-task-input";

// Storage that never answers must not leave the sheet on a spinner. A late value
// cannot replace a mode chosen meanwhile: the store's merge keeps the live choice.
const HYDRATION_WAIT_MS = 3000;

/**
 * Everything below the sheet's own chrome: the mode choice, the shared task
 * field, and the chosen mode's panel with its footer.
 *
 * Split out from `AdaptiveModalSheet` so the layout can be measured at a given
 * width without the sheet's platform presentation, which the app's browser test
 * harness renders as nothing on the compact path.
 */
export function OrchestrateSheetBody({
  primaryServerId,
  agentId,
  workspaceId = null,
  draftModel = null,
  initialTask = "",
  attachmentCount = 0,
  attachmentContent,
  onClose,
  onStartLocalRun,
  remoteUnavailableReason = null,
  eligibleServerIds,
}: OrchestrateSheetProps): ReactElement {
  const { t } = useTranslation();
  const { mode, setMode, isHydrated } = useOrchestrateMode();
  const [task, setTask] = useState(initialTask);
  const hosts = useHosts();
  const [hydrationWaitElapsed, setHydrationWaitElapsed] = useState(false);
  useEffect(() => {
    if (isHydrated) return undefined;
    const timer = setTimeout(() => setHydrationWaitElapsed(true), HYDRATION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isHydrated]);

  // Modes 2 and 3 start a different agent from a prompt string, so the chat's
  // attachments have nowhere to go. Saying so is the panel's business; this is
  // the reason it reports.
  const attachmentsUnsupportedReason = useMemo(
    () =>
      attachmentCount > 0 && mode !== "local"
        ? t("orchestrate.attachmentsUnsupported", { count: attachmentCount })
        : null,
    [attachmentCount, mode, t],
  );

  // The sheet covers the composer, so the person cannot see what is attached.
  // Mode 1 sends those attachments with the run; the other two keep them in the
  // chat and say so before the person starts anything.
  const attachmentSummary = useMemo(() => {
    if (attachmentCount === 0) return null;
    return mode === "local"
      ? t("orchestrate.attachmentsTravel", { count: attachmentCount })
      : t("orchestrate.attachmentsStayInChat", { count: attachmentCount });
  }, [attachmentCount, mode, t]);

  const hasOtherComputer = useMemo(
    () => hosts.some((host) => host.serverId !== primaryServerId),
    [hosts, primaryServerId],
  );

  const options = useMemo<OrchestrateModeOption[]>(
    () =>
      ORCHESTRATE_MODE_IDS.map((id) => {
        // Mode 1's main agent is this chat, so it needs a chat. Modes 2 and 3
        // create their own agents and stay available from a non-chat entry point.
        let reason: string | null = remoteUnavailableReason;
        if (id === "local") {
          reason = agentId ? null : t("orchestrate.mode.local.unavailableNoChat");
        } else if (id === "cross-host") {
          reason = hasOtherComputer ? null : t("orchestrate.mode.crossHost.unavailableNoComputer");
        }
        return {
          id,
          title: t(MODE_TITLES[id]),
          description: reason ?? t(MODE_DESCRIPTIONS[id]),
          unavailable: reason !== null,
        };
      }),
    [agentId, hasOtherComputer, remoteUnavailableReason, t],
  );

  const handleTaskChange = useCallback((next: string) => setTask(next), []);

  // One footer layout for every mode: the disabled reason sits directly above
  // the actions, the primary is the only filled button, and Cancel closes the sheet.
  const renderFooter = useCallback(
    (footer: OrchestrateFooter): ReactElement => (
      <View style={styles.footer} testID="orchestrate-footer">
        {footer.primaryDisabled && footer.disabledReason ? (
          <Text style={styles.disabledReason} testID="orchestrate-footer-disabled-reason">
            {footer.disabledReason}
          </Text>
        ) : null}
        <View style={styles.footerActions}>
          {footer.extra}
          {footer.secondary ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={footer.secondary.onPress}
              testID={footer.secondary.testID}
            >
              {footer.secondary.label}
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" onPress={onClose} testID="orchestrate-cancel">
            {t("orchestrate.cancel")}
          </Button>
          <Button
            variant="default"
            size="sm"
            onPress={footer.onPrimary}
            disabled={footer.primaryDisabled}
            loading={footer.busy}
            testID="orchestrate-primary"
          >
            {footer.primaryLabel}
          </Button>
        </View>
      </View>
    ),
    [onClose, t],
  );

  const panelProps = {
    primaryServerId,
    agentId,
    workspaceId,
    task,
    onTaskChange: handleTaskChange,
    attachmentsUnsupportedReason,
    onClose,
    renderFooter,
  };

  if (!isHydrated && !hydrationWaitElapsed) {
    // The remembered mode is still loading; wait briefly, then show the default.
    return (
      <View style={styles.loading} testID="orchestrate-loading">
        <LoadingSpinner size={16} color={styles.loadingColor.color} />
      </View>
    );
  }

  return (
    <View style={styles.content} testID="orchestrate-body">
      <OrchestrateModePicker
        mode={mode}
        options={options}
        onChange={setMode}
        heading={t("orchestrate.modeHeading")}
        changeLabel={t("orchestrate.changeMode")}
      />
      <Field label={t("orchestrate.taskLabel")}>
        <View style={styles.taskSurface}>
          <FormTextInput
            initialValue={task}
            onChangeText={handleTaskChange}
            placeholder={t(TASK_PLACEHOLDERS[mode])}
            placeholderTextColor={styles.taskPlaceholder.color}
            multiline
            numberOfLines={4}
            autoCorrect={false}
            style={styles.taskInput}
            accessibilityLabel={t("orchestrate.taskLabel")}
            testID={TASK_TEST_ID}
          />
        </View>
      </Field>
      {attachmentContent ? <View testID="orchestrate-attachments">{attachmentContent}</View> : null}
      {attachmentSummary ? (
        <Text style={styles.attachmentSummary} testID="orchestrate-attachment-summary">
          {attachmentSummary}
        </Text>
      ) : null}
      {mode === "local" ? (
        <OrchestrateLocalPanel {...panelProps} onStartRun={onStartLocalRun} />
      ) : null}
      {mode === "cross-host" ? (
        <CrossHostRunPanel
          {...panelProps}
          draftModel={draftModel}
          eligibleServerIds={eligibleServerIds}
          // This shell owns the one shared Task field; the panel must not add a second.
          showTaskField={false}
        />
      ) : null}
      {mode !== "local" && mode !== "cross-host" ? <RemoteAgentPanel {...panelProps} /> : null}
    </View>
  );
}

/**
 * One sheet, three kinds of orchestration. The shell owns the mode, the shared
 * task text and the footer layout, so switching modes never loses what was typed
 * and every mode ends with the same single primary action.
 */
export function OrchestrateSheet(props: OrchestrateSheetProps): ReactElement {
  const { t } = useTranslation();
  const header = useMemo<SheetHeader>(() => ({ title: t("orchestrate.title") }), [t]);
  const fallback = useMemo(
    () => (
      <View style={styles.content} testID="orchestrate-render-error">
        <Text style={styles.disabledReason} accessibilityRole="alert">
          {t("orchestrate.renderError")}
        </Text>
        <Button onPress={props.onClose} testID="orchestrate-error-close">
          {t("common.actions.close")}
        </Button>
      </View>
    ),
    [props.onClose, t],
  );
  return (
    <AdaptiveModalSheet
      header={header}
      visible
      onClose={props.onClose}
      testID="orchestrate-sheet"
      // Wide enough that the three mode names sit on one line each at the
      // desktop three-across layout instead of truncating to "On this co…".
      desktopMaxWidth={720}
    >
      <OrchestrateErrorBoundary serverId={props.primaryServerId} fallback={fallback}>
        <OrchestrateSheetBody {...props} />
      </OrchestrateErrorBoundary>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  content: {
    gap: theme.spacing[4],
  },
  // A bare multiline input has no edge of its own, so the field it belongs to
  // would read as plain text rather than something editable. The same bordered
  // surface Settings uses for a textarea.
  taskSurface: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  taskInput: {
    minHeight: 72,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    textAlignVertical: "top",
  },
  taskPlaceholder: {
    color: theme.colors.foregroundMuted,
  },
  attachmentSummary: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  footer: {
    gap: theme.spacing[2],
  },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
  },
  disabledReason: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  loading: {
    alignItems: "center",
    paddingVertical: theme.spacing[6],
  },
  loadingColor: {
    color: theme.colors.foregroundMuted,
  },
}));
