import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { GitReplayState, GitToolsOperation } from "@getpaseo/protocol/git-tools";
import { useSessionStore } from "@/stores/session-store";
import { useGitReadRuntime } from "./use-read-runtime";
import { useGitToolsCopy } from "./use-copy";
import { openGitReplayDraft } from "./replay-draft";
import { gitReplayDrafts, replayDraftKey } from "./replay-drafts";
import { replayActionOperation, replayActionReason, type GitReplayAction } from "./replay-actions";
import { GitReplayPlanSheet } from "./replay-plan-sheet";
import { GitReplayPreviewSheet, type GitReplayPreviewQuery } from "./replay-preview-sheet";
import type { GitToolsModel, GitToolsState } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { GitReplayEditSheet } from "./replay-edit-sheet";
import { GitReplaySavedSheet } from "./replay-saved-sheet";
import { replayConfirmation } from "./replay-confirmation";
export interface GitReplayBinding {
  state: GitReplayState | null;
  pending: boolean;
  open: () => void;
  inspect: () => void;
  act: (action: GitReplayAction) => void;
  runtimeSupported: boolean;
}
function savedPreviewState(
  saved: { previewId: string; planId: string } | null,
  previewId: string,
  current: GitReplayState | null,
) {
  return saved?.previewId === previewId && saved.planId === current?.plan?.planId ? current : null;
}

function visibleEditState(visible: boolean, current: GitReplayState | null) {
  return visible ? current : null;
}
export function GitReplayRuntime({
  scope,
  model,
  state,
  enabled,
  confirm,
  children,
}: {
  scope: { serverId: string; workspaceId: string };
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  confirm: (value: GitConfirmation) => void;
  children: (binding: GitReplayBinding | null) => ReactNode;
}) {
  const copy = useGitToolsCopy();
  const [visible, setVisible] = useState(false);
  const [editVisible, setEditVisible] = useState(false);
  const closeEdit = useCallback(() => setEditVisible(false), []);
  const [query, setQuery] = useState<GitReplayPreviewQuery | null>(null);
  const [savedForPreview, setSavedForPreview] = useState<{
    previewId: string;
    planId: string;
  } | null>(null);
  const runtimeSupported = useSessionStore(
    (store) => store.sessions[scope.serverId]?.serverInfo?.features?.gitToolsReplayRuntime === true,
  );
  const inspectRead = useCallback(
    (client: DaemonClient) => client.workspaceGitToolsReplayInspect(scope.workspaceId),
    [scope.workspaceId],
  );
  const inspected = useGitReadRuntime<GitReplayState>({
    ...scope,
    feature: "gitToolsReplayPlans",
    queryKey: "replayInspect",
    enabled: !!state.snapshot,
    sourceAuthorized: state.load !== "denied",
    read: inspectRead,
  });
  const [reviewedSlot, setReviewedSlot] = useState<{
    owner: typeof inspected.model;
    state: GitReplayState;
  } | null>(null);
  const closeReviewed = useCallback(() => setReviewedSlot(null), []);
  const previewRead = useCallback(
    (client: DaemonClient) => {
      if (!query) throw new Error("GIT_TOOLS_INVALID_QUERY");
      return client.workspaceGitToolsReplayPreview(scope.workspaceId, query);
    },
    [scope.workspaceId, query],
  );
  const preview = useGitReadRuntime({
    ...scope,
    feature: "gitToolsReplayPlans",
    queryKey: JSON.stringify(query),
    enabled: visible && !!query,
    sourceAuthorized: state.load !== "denied" && inspected.state.load !== "denied",
    read: previewRead,
  });
  const draft = useMemo(() => {
    const page = preview.state.page;
    if (!page) return null;
    const key = replayDraftKey(scope.serverId, scope.workspaceId, page);
    return openGitReplayDraft(page, gitReplayDrafts.read(key), (rows) =>
      gitReplayDrafts.save(key, rows),
    );
  }, [preview.state.page, scope.serverId, scope.workspaceId]);
  useEffect(() => () => draft?.close(), [draft]);
  const snapshotToken = state.snapshot?.stateToken;
  useEffect(() => {
    if (inspected.active && snapshotToken && !state.pending) void inspected.model.refresh();
  }, [inspected.active, inspected.model, snapshotToken, state.pending]);
  const accept = useCallback(
    (replay: GitReplayState) => {
      inspected.model.adopt(replay);
    },
    [inspected.model],
  );
  const save = useCallback(
    (operation: GitToolsOperation) =>
      model.execute(operation, model.getState().snapshot, true, (replay) => {
        accept(replay);
        if (operation.kind === "replayPlanSave" && replay.plan)
          setSavedForPreview({ previewId: operation.previewId, planId: replay.plan.planId });
      }),
    [model, accept],
  );
  const close = useCallback(() => setVisible(false), []);
  const open = useCallback(() => {
    setQuery(null);
    setSavedForPreview(null);
    setVisible(true);
  }, []);
  const inspect = useCallback(() => {
    void inspected.model.refresh();
  }, [inspected.model]);
  const act = useCallback(
    (action: GitReplayAction) => {
      const current = inspected.model.getState().page;
      const snapshot = model.getState().snapshot;
      if (!current || !snapshot || !enabled) return;
      if (action === "start") {
        setReviewedSlot({ owner: inspected.model, state: current });
        return;
      }
      if (action === "edit-commit") {
        if (
          !replayActionReason(current, action, {
            plans: inspected.supported,
            runtime: runtimeSupported,
          })
        )
          setEditVisible(true);
        return;
      }
      const operation = replayActionOperation(current, action, {
        plans: inspected.supported,
        runtime: runtimeSupported,
      });
      if (!operation) {
        model.reportNotice(
          replayActionReason(current, action, {
            plans: inspected.supported,
            runtime: runtimeSupported,
          }) ?? "Inspect the replay state before choosing this action.",
        );
        return;
      }
      if (action === "continue") {
        void save(operation);
        return;
      }
      const review = replayConfirmation(action, current.operation);
      confirm({
        operation,
        snapshot,
        receiveReplay: accept,
        title: copy(review.title),
        message: copy(review.message),
        ...(review.acknowledgement
          ? {
              acknowledgement: copy(review.acknowledgement),
            }
          : {}),
      });
      setVisible(false);
    },
    [
      inspected.model,
      inspected.supported,
      model,
      enabled,
      runtimeSupported,
      save,
      confirm,
      copy,
      accept,
    ],
  );
  const start = useCallback(
    (reviewed: GitReplayState) => {
      const snapshot = model.getState().snapshot;
      if (!snapshot || !enabled || reviewed.workspaceId !== scope.workspaceId) return;
      const operation = replayActionOperation(reviewed, "start", {
        plans: inspected.supported,
        runtime: runtimeSupported,
      });
      if (!operation || !reviewed.plan) return;
      confirm({
        operation,
        snapshot,
        receiveReplay: accept,
        title: copy("Rewrite {{count}} commits", {
          count: reviewed.plan.steps.filter((step) => step.kind !== "drop").length,
        }),
        message: copy(
          "Start the reviewed saved plan on {{branch}} from {{head}}. Commit identities may change; the host keeps a recovery branch.",
          { branch: reviewed.plan.branch, head: reviewed.plan.originalHead.slice(0, 7) },
        ),
        acknowledgement: copy(
          "I understand commit identities or edits may be changed or abandoned.",
        ),
      });
      setVisible(false);
      setReviewedSlot(null);
    },
    [
      model,
      enabled,
      scope.workspaceId,
      inspected.supported,
      runtimeSupported,
      confirm,
      copy,
      accept,
    ],
  );
  const binding = useMemo<GitReplayBinding>(
    () => ({
      state: inspected.state.load === "denied" ? null : inspected.state.page,
      pending: state.pending,
      open,
      inspect,
      act,
      runtimeSupported,
    }),
    [
      inspected.state.load,
      inspected.state.page,
      state.pending,
      open,
      inspect,
      act,
      runtimeSupported,
    ],
  );
  const editState = visibleEditState(editVisible, inspected.state.page);
  return (
    <>
      {children(inspected.supported ? binding : null)}
      {reviewedSlot?.owner === inspected.model ? (
        <GitReplaySavedSheet
          reviewed={reviewedSlot.state}
          runtimeSupported={runtimeSupported}
          available={enabled}
          visible={inspected.active}
          onStart={start}
          onClose={closeReviewed}
        />
      ) : null}
      {editState ? (
        <GitReplayEditSheet
          key={JSON.stringify([
            scope.serverId,
            scope.workspaceId,
            editState.plan?.planId,
            editState.currentCommit?.oid,
          ])}
          current={editState}
          model={model}
          visible={inspected.active}
          enabled={enabled}
          runtimeSupported={runtimeSupported}
          draftKey={JSON.stringify([
            "replay-edit",
            scope.serverId,
            scope.workspaceId,
            editState.plan?.planId,
            editState.currentCommit?.oid,
          ])}
          receive={accept}
          onClose={closeEdit}
        />
      ) : null}
      {visible && !preview.state.page ? (
        <GitReplayPreviewSheet
          visible={preview.active}
          pending={preview.state.pending}
          available={enabled && preview.supported}
          notice={preview.state.error}
          onClose={close}
          onPreview={setQuery}
        />
      ) : null}
      {visible && preview.state.page && draft ? (
        <GitReplayPlanSheet
          preview={preview.state.page}
          model={draft}
          visible={preview.active}
          pending={state.pending}
          available={enabled}
          scopeLabel={scope.workspaceId}
          saved={savedPreviewState(
            savedForPreview,
            preview.state.page.previewId,
            inspected.state.page,
          )}
          runtimeSupported={runtimeSupported}
          notice={state.notice ?? preview.state.error}
          onClose={close}
          onSave={save}
          onStart={start}
        />
      ) : null}
    </>
  );
}
