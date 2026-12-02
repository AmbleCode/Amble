import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { UserComposerAttachment, WorkspaceFileComposerAttachment } from "@/attachments/types";
import { getWorkspaceFileAttachmentKey } from "@/attachments/workspace-file";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  createFileFreshnessModel,
  replaceCapturedAttachment,
  type FreshnessScope,
  type FreshnessState,
} from "./model";
import { describeFreshness, formatCaptureTime, type FreshnessAction } from "./presentation";
import { FreshnessReview } from "./review";

interface Props {
  serverId: string;
  workspaceId?: string | null;
  cwd: string;
  conversationId: string;
  draftOwner: object;
  client: Pick<DaemonClient, "readFile"> | null;
  attachments: UserComposerAttachment[];
  onChangeAttachments: (
    updater: (current: UserComposerAttachment[]) => UserComposerAttachment[],
  ) => void;
  enabled: boolean;
  compact: boolean;
}

/**
 * Sits under the attachment pills, which already own each file's identity and removal. Each row
 * names the file once and says what the message will send; review opens only on request.
 */
export function FileFreshnessPanel(props: Props) {
  const { t } = useTranslation();
  const { serverId, workspaceId, cwd, conversationId, draftOwner, client } = props;
  const scope = useMemo(
    () => ({
      serverId,
      workspaceId: workspaceId ?? "",
      cwd,
      conversationId,
      draftOwner,
      connectionOwner: client,
    }),
    [serverId, workspaceId, cwd, conversationId, draftOwner, client],
  );
  const current = useRef({ scope, attachments: props.attachments, enabled: props.enabled });
  current.current = { scope, attachments: props.attachments, enabled: props.enabled };
  const getCurrent = useCallback(
    () => ({
      ...current.current,
      attachments: current.current.attachments.filter(
        (item): item is WorkspaceFileComposerAttachment => item.kind === "workspace_file",
      ),
    }),
    [],
  );
  const files = props.attachments.filter(
    (item): item is WorkspaceFileComposerAttachment => item.kind === "workspace_file",
  );
  if (files.length === 0) return null;
  return (
    <View style={styles.panel} testID="composer-file-freshness">
      {files.map((attachment) => (
        <FreshnessRow
          key={getWorkspaceFileAttachmentKey(attachment)}
          attachment={attachment}
          scope={scope}
          getCurrent={getCurrent}
          client={props.client}
          onChangeAttachments={props.onChangeAttachments}
          enabled={props.enabled}
          compact={props.compact}
        />
      ))}
      {!props.enabled ? (
        <Text style={styles.hint} testID="file-freshness-disabled">
          {t("workspaceChrome.composer.fileFreshness.disabled", {
            defaultValue: "Connect to the computer and finish the current send to check files.",
          })}
        </Text>
      ) : null}
    </View>
  );
}

function FreshnessRow({
  attachment,
  scope,
  getCurrent,
  client,
  onChangeAttachments,
  enabled,
  compact,
}: {
  attachment: WorkspaceFileComposerAttachment;
  scope: FreshnessScope;
  getCurrent: () => {
    scope: FreshnessScope;
    attachments: readonly WorkspaceFileComposerAttachment[];
    enabled: boolean;
  };
  client: Props["client"];
  onChangeAttachments: Props["onChangeAttachments"];
  enabled: boolean;
  compact: boolean;
}) {
  const { t } = useTranslation();
  const model = useMemo(
    () =>
      createFileFreshnessModel({
        scope,
        attachment,
        getCurrent,
        read: async (cwd, path, maxBytes) => {
          if (!client) throw new Error("FILE_FRESHNESS_READ_DENIED_OR_UNAVAILABLE");
          return client.readFile(cwd, path, undefined, maxBytes);
        },
        replace: (expected, next) =>
          onChangeAttachments((current) =>
            replaceCapturedAttachment(
              current,
              expected,
              next,
              (value) =>
                value.kind === "workspace_file" &&
                JSON.stringify(value) === JSON.stringify(expected),
            ),
          ),
      }),
    [scope, attachment, getCurrent, client, onChangeAttachments],
  );
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const check = useCallback(() => {
    void model.check();
  }, [model]);
  const refresh = useCallback(() => {
    void model.refresh();
  }, [model]);
  const { reviewLatest, checkFromReview } = useReviewRecheck(model, state);
  const captureTime = attachment.capture ? formatCaptureTime(attachment.capture.capturedAt) : null;
  const translate = useCallback(
    (key: string, options: { defaultValue: string; time?: string }) => t(key, options),
    [t],
  );
  const view = describeFreshness(state, captureTime, translate);
  const checking = state.status === "checking";
  const reviewing = state.status === "changed" && state.reviewing;
  const fileName = attachment.path.split("/").pop() || attachment.path;
  const actionLabel = actionCopy(view.action, reviewing, translate);
  const hitSlop = compact ? 6 : undefined;
  const isReview = view.action === "review";
  const accessibilityState = useMemo(
    () => (isReview ? { expanded: reviewing } : undefined),
    [isReview, reviewing],
  );
  return (
    <View style={styles.row} testID="file-freshness-row">
      <View style={styles.summary}>
        <View
          style={styles.identity}
          accessible
          accessibilityLabel={`${attachment.path}, ${view.badge}`}
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.fileName} numberOfLines={1}>
            {fileName}
          </Text>
          <StatusBadge size="xs" variant={view.variant} label={view.badge} />
        </View>
        {view.action && actionLabel ? (
          <Button
            size="sm"
            variant={
              view.action === "capture" || (view.action === "review" && !reviewing)
                ? "secondary"
                : "ghost"
            }
            onPress={view.action === "review" ? model.review : check}
            disabled={!enabled || checking}
            loading={checking}
            hitSlop={hitSlop}
            accessibilityLabel={`${actionLabel}: ${attachment.path}`}
            accessibilityState={accessibilityState}
            testID={view.action === "review" ? "file-freshness-review" : "file-freshness-check"}
          >
            {actionLabel}
          </Button>
        ) : null}
      </View>
      {view.hint ? <Text style={styles.hint}>{view.hint}</Text> : null}
      {reviewLatest !== null ? (
        <FreshnessReview
          path={attachment.path}
          captured={attachment.capture?.content ?? ""}
          latest={reviewLatest}
          compact={compact}
          disabled={!enabled || checking}
          checking={checking}
          onCheck={checkFromReview}
          onRefresh={refresh}
        />
      ) : null}
    </View>
  );
}

type FreshnessModel = ReturnType<typeof createFileFreshnessModel>;

/**
 * Check again from an open review reruns the read-only check and keeps the review in place with
 * the last reviewed read until the new result arrives. The attachment is not replaced.
 */
function useReviewRecheck(model: FreshnessModel, state: FreshnessState) {
  const [recheckFromReview, setRecheckFromReview] = useState(false);
  const lastReviewed = useRef<string | null>(null);
  if (state.status === "changed" && state.reviewing) lastReviewed.current = state.content;
  const checkFromReview = useCallback(() => {
    setRecheckFromReview(true);
    void model.check();
  }, [model]);
  useEffect(() => {
    if (!recheckFromReview || state.status === "checking") return;
    if (state.status === "changed" && !state.reviewing) model.review();
    setRecheckFromReview(false);
  }, [recheckFromReview, state, model]);
  let reviewLatest: string | null = null;
  if (state.status === "changed" && (state.reviewing || recheckFromReview))
    reviewLatest = state.content;
  else if (state.status === "checking" && recheckFromReview) reviewLatest = lastReviewed.current;
  return { reviewLatest, checkFromReview };
}

function actionCopy(
  action: FreshnessAction,
  reviewing: boolean,
  t: (key: string, options: { defaultValue: string }) => string,
): string | null {
  switch (action) {
    case "capture":
      return t("workspaceChrome.composer.fileFreshness.capture", { defaultValue: "Capture file" });
    case "check":
      return t("workspaceChrome.composer.fileFreshness.check", {
        defaultValue: "Check for changes",
      });
    case "checkAgain":
      return t("workspaceChrome.composer.fileFreshness.checkAgain", {
        defaultValue: "Check again",
      });
    case "retry":
      return t("workspaceChrome.composer.fileFreshness.retry", { defaultValue: "Try again" });
    case "review":
      return reviewing
        ? t("workspaceChrome.composer.fileFreshness.hideReview", { defaultValue: "Hide changes" })
        : t("workspaceChrome.composer.fileFreshness.review", { defaultValue: "Review changes" });
    case null:
      return null;
  }
}

const styles = StyleSheet.create((theme) => ({
  panel: {
    width: "100%",
    gap: theme.spacing[2],
    paddingTop: theme.spacing[1],
  },
  row: { gap: theme.spacing[1] },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    columnGap: theme.spacing[3],
    rowGap: theme.spacing[1],
    minHeight: theme.spacing[8],
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 1,
    minWidth: 0,
  },
  fileName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
