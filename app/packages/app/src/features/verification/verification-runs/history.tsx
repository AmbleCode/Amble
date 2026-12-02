import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  LibraryArtifactPreview,
  type ArtifactHost,
  type LibraryArtifact,
} from "@/features/agent-session/artifacts-library";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { clearAgentAttentionOnSelect } from "@/workspace/clear-agent-attention";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { useVerificationRunHistory } from "./use-history";
import type { VerificationRun } from "./model";
import { verificationOutcomeCopy } from "./outcome";

export function VerificationRunHistory({
  history,
  selectedScreenshotIds,
  disabled,
}: {
  history: ReturnType<typeof useVerificationRunHistory>;
  selectedScreenshotIds: readonly string[];
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [preview, setPreview] = useState<{ owner: object; entry: LibraryArtifact } | null>(null);
  const [feedback, setFeedback] = useState<{ owner: object; failed: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const pendingAction = useRef(false);
  const generation = useRef(0);
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  useEffect(() => {
    invalidate();
    setPreview(null);
    setFeedback(null);
    setPending(false);
    pendingAction.current = false;
    return invalidate;
  }, [history.owner, disabled, history.status, invalidate]);
  const perform = useCallback(
    async (action: (current: () => boolean) => Promise<void>) => {
      if (pendingAction.current || disabled || !history.current()) return;
      const at = generation.current;
      const current = () => at === generation.current && history.current();
      pendingAction.current = true;
      setPending(true);
      setFeedback(null);
      try {
        await action(current);
      } catch {
        if (at === generation.current && history.current())
          setFeedback({ owner: history.owner, failed: true });
      } finally {
        if (current()) {
          pendingAction.current = false;
          setPending(false);
        }
      }
    },
    [disabled, history],
  );
  const openConversation = useCallback(
    (row: VerificationRun) => {
      void perform(async (current) => {
        await history.authorizeReference(row);
        if (!current() || !row.conversationId) return;
        clearAgentAttentionOnSelect(row.scope.serverId, row.conversationId);
        router.push(buildHostAgentDetailRoute(row.scope.serverId, row.conversationId) as Href);
      });
    },
    [perform, history, router],
  );
  const openArtifact = useCallback(
    (row: VerificationRun, entry: LibraryArtifact) => {
      void perform(async (current) => {
        await history.authorizeReference(row);
        if (current()) setPreview({ owner: history.owner, entry });
      });
    },
    [perform, history],
  );
  const forget = useCallback(
    (row: VerificationRun) => {
      void perform(async (current) => {
        const accepted = await confirmDialog({
          title: t("verificationRuns.forgetTitle", { defaultValue: "Forget this saved run?" }),
          message: t("verificationRuns.forgetMessage", {
            defaultValue:
              "Removes this device’s saved metadata. Tests, conversations and files are kept.",
          }),
          confirmLabel: t("verificationRuns.forget", { defaultValue: "Forget" }),
          cancelLabel: t("verificationRuns.cancel", { defaultValue: "Cancel" }),
          destructive: true,
        });
        if (accepted && current() && !(await history.forget(row)))
          throw new Error("VERIFICATION_RUNS_FORGET_FAILED");
      });
    },
    [perform, history, t],
  );
  const selected = history.selected;
  const link = useCallback(() => {
    if (!selected) return;
    void perform(async (current) => {
      if (!(await history.link(selected, selectedScreenshotIds)))
        throw new Error("VERIFICATION_RUNS_REFERENCE_UNAVAILABLE");
      if (current()) setFeedback({ owner: history.owner, failed: false });
    });
  }, [perform, history, selected, selectedScreenshotIds]);
  const closePreview = useCallback(() => setPreview(null), []);
  const refresh = useCallback(() => {
    void history.refresh();
  }, [history]);
  const selectLatest = useCallback(() => history.select(null), [history]);
  const selectRun = useCallback((runId: string) => history.select(runId), [history]);
  const host = useMemo<ArtifactHost | null>(
    () =>
      history.scope && history.client
        ? {
            serverId: history.scope.serverId,
            serverName: "",
            connected: true,
            client: history.client,
          }
        : null,
    [history.scope, history.client],
  );
  const selectedPreview =
    preview?.owner === history.owner && history.current() && !disabled ? preview.entry : null;
  return (
    <View style={styles.section} testID="verification-run-history">
      <Text style={styles.heading}>
        {t("verificationRuns.title", { defaultValue: "Saved test runs" })}
      </Text>
      <Text style={styles.body}>
        {t("verificationRuns.localOnly", {
          defaultValue:
            "Saved on this device. Outcomes are historical; current content is not verified.",
        })}
      </Text>
      <HistoryStatus history={history} />
      <View style={styles.actions}>
        <Button
          size={size}
          variant="ghost"
          disabled={historyRefreshDisabled(history, disabled, pending)}
          onPress={refresh}
        >
          {t("verificationRuns.refresh", { defaultValue: "Refresh history" })}
        </Button>
        {selected ? (
          <Button
            size={size}
            variant="outline"
            disabled={disabled || pending}
            onPress={selectLatest}
            testID="verification-run-latest"
          >
            {t("verificationRuns.latest", { defaultValue: "Latest run" })}
          </Button>
        ) : null}
      </View>
      {history.entries.map((row) => (
        <VerificationRunRow
          key={row.run.runId}
          row={row}
          size={size}
          disabled={disabled || pending}
          selected={selected?.run.runId === row.run.runId}
          onSelect={selectRun}
          onOpenConversation={openConversation}
          onOpenArtifact={openArtifact}
          onForget={forget}
        />
      ))}
      {selected && history.canLink ? (
        <Button
          size={size}
          variant="outline"
          disabled={disabled || pending}
          onPress={link}
          testID="verification-run-link"
        >
          {selectedScreenshotIds.length
            ? t("verificationRuns.link", { defaultValue: "Link selected screenshots" })
            : t("verificationRuns.linkConversation", { defaultValue: "Link current conversation" })}
        </Button>
      ) : null}
      {feedback?.owner === history.owner ? (
        <Text style={styles.body} accessibilityLiveRegion="polite">
          {feedback.failed
            ? t("verificationRuns.refsUnavailable", {
                defaultValue: "Saved references are unavailable or no longer authorized.",
              })
            : t("verificationRuns.linked", { defaultValue: "Selected saved references linked." })}
        </Text>
      ) : null}
      {selectedPreview && host ? (
        <LibraryArtifactPreview
          key={selectedPreview.key}
          host={host}
          entry={selectedPreview}
          onClose={closePreview}
        />
      ) : null}
    </View>
  );
}
type HistoryState = ReturnType<typeof useVerificationRunHistory>;
type HistoryControlSize = "sm" | "md";
type OpenArtifact = (row: VerificationRun, entry: LibraryArtifact) => void;

function historyRefreshDisabled(history: HistoryState, disabled: boolean, pending: boolean) {
  return (
    disabled || pending || !history.client || !history.current() || history.status === "checking"
  );
}

function HistoryStatus({ history }: { history: HistoryState }) {
  const { t } = useTranslation();
  return (
    <>
      {history.status === "checking" ? (
        <Text style={styles.body}>
          {t("verificationRuns.checking", { defaultValue: "Checking access…" })}
        </Text>
      ) : null}
      {history.status === "unavailable" ? (
        <Text style={styles.body}>
          {t("verificationRuns.unavailable", {
            defaultValue:
              "VERIFICATION_RUNS_UNAVAILABLE · Saved runs cannot be accessed with this connection.",
          })}
        </Text>
      ) : null}
      {history.status === "offline" ? (
        <Text style={styles.body}>
          {t("verificationRuns.offline", {
            defaultValue: "Connect to this computer to review saved test runs.",
          })}
        </Text>
      ) : null}
      {history.status === "denied" ? (
        <Text style={styles.body}>
          {t("verificationRuns.denied", {
            defaultValue: "Access to saved runs is no longer available for this workspace.",
          })}
        </Text>
      ) : null}
      {history.status === "ready" && !history.entries.length ? (
        <Text style={styles.body}>
          {t("verificationRuns.empty", { defaultValue: "No saved test runs for this workspace." })}
        </Text>
      ) : null}
      {history.saveFailed ? (
        <Text style={styles.body}>
          {t("verificationRuns.saveFailed", {
            defaultValue:
              "VERIFICATION_RUNS_SAVE_FAILED · History could not be saved. The receipt is retained for retry.",
          })}
        </Text>
      ) : null}
    </>
  );
}

function VerificationRunRow({
  row,
  size,
  disabled,
  selected,
  onSelect,
  onOpenConversation,
  onOpenArtifact,
  onForget,
}: {
  row: VerificationRun;
  size: HistoryControlSize;
  disabled: boolean;
  selected: boolean;
  onSelect(runId: string): void;
  onOpenConversation(row: VerificationRun): void;
  onOpenArtifact: OpenArtifact;
  onForget(row: VerificationRun): void;
}) {
  const { t } = useTranslation();
  const selectRow = useCallback(() => onSelect(row.run.runId), [onSelect, row.run.runId]);
  const openRowConversation = useCallback(() => onOpenConversation(row), [onOpenConversation, row]);
  const forgetRow = useCallback(() => onForget(row), [onForget, row]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  const outcome = verificationOutcomeCopy(row.result?.finishedAt ? row.result.status : "unknown");
  return (
    <View key={row.run.runId} style={styles.row} testID={`verification-run-${row.run.runId}`}>
      <Text style={styles.heading}>{t(outcome.key, { defaultValue: outcome.defaultValue })}</Text>
      {row.result?.selection ? (
        <Text style={styles.body}>
          {t("verificationRuns.recordedCheck", {
            defaultValue: "Recorded check: {{file}}",
            file: row.result.selection,
          })}
        </Text>
      ) : null}
      {row.result ? (
        <Text style={styles.body}>
          {t("verificationRuns.started", {
            defaultValue: "Started {{time}}",
            time: new Date(row.result.startedAt).toLocaleString(),
          })}
        </Text>
      ) : null}
      {row.result?.finishedAt ? (
        <Text style={styles.body}>
          {t("verificationRuns.finished", {
            defaultValue: "Finished {{time}}",
            time: new Date(row.result.finishedAt).toLocaleString(),
          })}
        </Text>
      ) : null}
      <Text style={styles.body}>
        {t("verificationRuns.captured", {
          defaultValue: "Saved {{time}}",
          time: new Date(row.savedAt).toLocaleString(),
        })}
      </Text>
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={disabled || !row.result}
          accessibilityState={accessibilityState}
          onPress={selectRow}
        >
          {t(selected ? "verificationRuns.selected" : "verificationRuns.select", {
            defaultValue: selected ? "Selected for review" : "Review this run",
          })}
        </Button>
        {row.conversationId ? (
          <Button size={size} variant="outline" disabled={disabled} onPress={openRowConversation}>
            {t("verificationRuns.openConversation", { defaultValue: "Open conversation" })}
          </Button>
        ) : null}
        <Button size={size} variant="ghost" disabled={disabled} onPress={forgetRow}>
          {t("verificationRuns.forget", { defaultValue: "Forget" })}
        </Button>
      </View>
      {row.artifacts.map((entry) => (
        <VerificationArtifactReference
          key={entry.key}
          row={row}
          entry={entry}
          size={size}
          disabled={disabled}
          onOpenArtifact={onOpenArtifact}
        />
      ))}
      {row.referencesUnavailable ? (
        <Text style={styles.body}>
          {t("verificationRuns.refsUnavailable", {
            defaultValue: "Saved references are unavailable or no longer authorized.",
          })}
        </Text>
      ) : null}
    </View>
  );
}

function VerificationArtifactReference({
  row,
  entry,
  size,
  disabled,
  onOpenArtifact,
}: {
  row: VerificationRun;
  entry: LibraryArtifact;
  size: HistoryControlSize;
  disabled: boolean;
  onOpenArtifact: OpenArtifact;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpenArtifact(row, entry), [onOpenArtifact, row, entry]);
  return (
    <View key={entry.key} style={styles.section}>
      <Button
        size={size}
        variant="outline"
        disabled={disabled}
        onPress={open}
        accessibilityLabel={t("verificationRuns.openArtifact", {
          defaultValue: "Preview saved artifact",
        })}
      >
        {entry.artifact.label}
      </Button>
      <Text style={styles.body}>
        {entry.artifact.capturedAt !== undefined
          ? t("verificationRuns.artifactCaptured", {
              defaultValue: "Captured {{time}}",
              time: new Date(entry.artifact.capturedAt).toLocaleString(),
            })
          : t("verificationRuns.referenceSaved", {
              defaultValue: "Referenced {{time}}",
              time: new Date(entry.mentionedAt).toLocaleString(),
            })}
      </Text>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  row: {
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  heading: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  body: { fontSize: theme.fontSize.sm, color: theme.colors.foregroundMuted, flexShrink: 1 },
}));
