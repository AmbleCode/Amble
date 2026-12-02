import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { GitToolsRepositorySettings } from "@getpaseo/protocol/git-tools";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import { GitConfirmationSheet, type GitConfirmation } from "./operation-sheet";
import { RepositorySettingsEditor } from "./settings-editor";
import type { useGitReadRuntime } from "./use-read-runtime";
import { useGitToolsCopy } from "./use-copy";
import {
  repositorySettingProblem,
  reviewRepositorySetting,
  selectRepositorySetting,
  type RepositorySettingDraft,
  type RepositorySettingKey,
  type RepositorySettingSelection,
} from "./settings-selection";
import { repositorySettingProblemLabel, settingsInspectAgain } from "./settings-labels";

type SettingsRuntime = ReturnType<typeof useGitReadRuntime<GitToolsRepositorySettings>>;
interface SettingsEditorRequest {
  owner: SettingsRuntime["model"];
  selection: RepositorySettingSelection;
}
interface SettingsReview {
  editor: SettingsEditorRequest;
  confirmation: GitConfirmation;
}

export function useRepositorySettingsActions({
  serverId,
  workspaceId,
  runtime,
  model,
  state,
  enabled,
}: {
  serverId: string;
  workspaceId: string;
  runtime: SettingsRuntime;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
}) {
  const copy = useGitToolsCopy();
  const supported = useSessionStore(
    (store) =>
      store.sessions[serverId]?.serverInfo?.features?.gitToolsRepositorySettingsWrite === true,
  );
  const sourceKey = JSON.stringify([serverId, workspaceId, runtime.sourceKey]);
  const [editor, setEditor] = useState<SettingsEditorRequest | null>(null);
  const [review, setReview] = useState<SettingsReview | null>(null);
  const attemptedPage = useRef<GitToolsRepositorySettings | null>(null);
  const completedEditors = useRef(new WeakSet<SettingsEditorRequest>());
  const readEditorDraft = useRef<() => RepositorySettingDraft>(() => ({
    value: "",
    remove: false,
  }));
  const live = useRef({ runtime, model, enabled, sourceKey });
  live.current = { runtime, model, enabled, sourceKey };
  const [, wake] = useState(0);
  const expiresAt = runtime.state.page?.expiresAt;
  useEffect(() => {
    if (!supported || !runtime.supported || !runtime.connected || !runtime.authorized)
      setReview(null);
  }, [supported, runtime.supported, runtime.connected, runtime.authorized]);
  useEffect(() => {
    if (!expiresAt || !runtime.active) return;
    const remaining = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(remaining) || remaining <= 0) return;
    const timer = setTimeout(() => wake((value) => value + 1), Math.min(remaining + 1, 2147483647));
    return () => clearTimeout(timer);
  }, [expiresAt, runtime.active]);

  const check = useCallback(
    (value: SettingsEditorRequest) => {
      const current = live.current;
      const reading = current.runtime.model.getState();
      if (value.owner !== current.runtime.model || reading.load !== "loaded" || reading.pending)
        return repositorySettingProblemLabel("stale");
      const problem = repositorySettingProblem(current.sourceKey, reading.page, value.selection);
      if (problem) return repositorySettingProblemLabel(problem);
      const pending = current.model.getState().pending;
      if (
        (!current.enabled && !pending) ||
        !current.runtime.active ||
        !current.runtime.connected ||
        !current.runtime.authorized
      )
        return "Connect and refresh the repository before continuing.";
      if (
        useSessionStore.getState().sessions[serverId]?.serverInfo?.features
          ?.gitToolsRepositorySettingsWrite !== true
      )
        return "This computer does not support repository-local setting changes.";
      if (attemptedPage.current === value.selection.page && !pending) return settingsInspectAgain;
      return null;
    },
    [serverId],
  );
  const open = useCallback(
    (key: RepositorySettingKey) => {
      const page = runtime.model.getState().page;
      if (!page || !enabled || !supported || !runtime.active) return;
      const selection = selectRepositorySetting(sourceKey, workspaceId, page, key);
      if (!selection) return;
      const request = { owner: runtime.model, selection };
      if (check(request)) return;
      setEditor(request);
      setReview(null);
    },
    [runtime.model, runtime.active, enabled, supported, sourceKey, workspaceId, check],
  );
  const closeEditor = useCallback(() => {
    if (editor)
      model.saveSettingDraft(
        editor.selection.sourceKey,
        editor.selection.row.key,
        readEditorDraft.current(),
      );
    setEditor((current) => (current === editor ? null : current));
  }, [editor, model]);
  const saveEditorDraft = useCallback(
    (draft: RepositorySettingDraft) => {
      if (editor && !completedEditors.current.has(editor))
        model.saveSettingDraft(editor.selection.sourceKey, editor.selection.row.key, draft);
    },
    [editor, model],
  );
  const closeReview = useCallback(
    () => setReview((current) => (current === review ? null : current)),
    [review],
  );
  const reviewDraft = useCallback(
    (draft: RepositorySettingDraft) => {
      if (!editor || check(editor)) return;
      const current = live.current;
      const parsed = reviewRepositorySetting(
        current.sourceKey,
        current.runtime.model.getState().page,
        editor.selection,
        draft,
      );
      const snapshot = current.model.getState().snapshot;
      if (!parsed.operation || !snapshot) return;
      const guard = { head: snapshot.head, stateToken: snapshot.stateToken };
      const confirmation: GitConfirmation = {
        operation: parsed.operation,
        snapshot: guard,
        title: copy(draft.remove ? "Remove repository-local value" : "Save repository-local value"),
        message: copy(
          draft.remove
            ? "Remove {{key}} from this repository's local configuration. Worktree overrides and global configuration remain unchanged; working files and index are preserved."
            : "Set {{key}} to {{value}} in this repository's local configuration. Worktree overrides and global configuration remain unchanged; working files and index are preserved.",
          { key: parsed.operation.key, value: parsed.operation.value ?? "" },
        ),
        eligibility: {
          expiresAtMs: Date.parse(editor.selection.page.expiresAt),
          check: () => {
            const problem = check(editor);
            if (problem) return problem;
            if (JSON.stringify(readEditorDraft.current()) !== JSON.stringify(draft))
              return settingsInspectAgain;
            const currentSnapshot = live.current.model.getState().snapshot;
            return currentSnapshot?.head === guard.head &&
              currentSnapshot.stateToken === guard.stateToken
              ? null
              : "The repository changed. Refresh and review the current state before retrying.";
          },
          subscribe: (listener) => {
            const readStop = editor.owner.subscribe(listener);
            const modelStop = current.model.subscribe(listener);
            const sessionStop = useSessionStore.subscribe(listener);
            return () => {
              readStop();
              modelStop();
              sessionStop();
            };
          },
        },
      };
      setReview({ editor, confirmation });
    },
    [editor, check, copy],
  );
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard, quiet, receiveReplay, receiveStashRecovery) => {
      const origin = review;
      if (
        !origin ||
        operation !== origin.confirmation.operation ||
        origin.confirmation.eligibility?.check() ||
        check(origin.editor)
      )
        return false;
      if (attemptedPage.current === origin.editor.selection.page) return false;
      if (
        guard?.head !== origin.confirmation.snapshot.head ||
        guard.stateToken !== origin.confirmation.snapshot.stateToken
      )
        return false;
      attemptedPage.current = origin.editor.selection.page;
      const completed = await model.execute(
        operation,
        guard,
        quiet,
        receiveReplay,
        receiveStashRecovery,
        (failure) => {
          if (
            failure.settingsMetadataDenied &&
            live.current.runtime.model === origin.editor.owner &&
            origin.editor.owner.denyPage(origin.editor.selection.page, failure.message)
          ) {
            setReview((current) => (current === origin ? null : current));
            setEditor((current) => (current === origin.editor ? null : current));
          }
        },
      );
      if (!completed || live.current.runtime.model !== origin.editor.owner) return false;
      completedEditors.current.add(origin.editor);
      setReview((current) => (current === origin ? null : current));
      setEditor((current) => (current === origin.editor ? null : current));
      model.saveSettingDraft(
        origin.editor.selection.sourceKey,
        origin.editor.selection.row.key,
        null,
      );
      void origin.editor.owner.refresh();
      return true;
    },
    [review, model, check],
  );
  const currentEditor = editor?.owner === runtime.model ? editor : null;
  const problem = currentEditor ? check(currentEditor) : null;
  const overlays = useMemo(
    () => (
      <>
        {currentEditor ? (
          <RepositorySettingsEditor
            key={`${currentEditor.selection.page.settingsToken}:${currentEditor.selection.row.key}`}
            selection={currentEditor.selection}
            visible={runtime.active && !review && runtime.state.load !== "denied"}
            problem={problem}
            onClose={closeEditor}
            onReview={reviewDraft}
            initialDraft={model.readSettingDraft(sourceKey, currentEditor.selection.row.key)}
            saveDraft={saveEditorDraft}
            readDraft={readEditorDraft}
          />
        ) : null}
        {review && review.editor === currentEditor ? (
          <GitConfirmationSheet
            confirmation={review.confirmation}
            visible={runtime.active && runtime.state.load !== "denied"}
            pending={state.pending}
            enabled={enabled && supported}
            scopeLabel={copy("Repository-local configuration")}
            notice={state.notice}
            onClose={closeReview}
            execute={execute}
          />
        ) : null}
      </>
    ),
    [
      currentEditor,
      runtime.active,
      runtime.state.load,
      review,
      problem,
      closeEditor,
      reviewDraft,
      state.pending,
      state.notice,
      enabled,
      supported,
      copy,
      closeReview,
      execute,
      model,
      sourceKey,
      saveEditorDraft,
    ],
  );
  return { supported, open, overlays, attemptedPage: attemptedPage.current };
}
