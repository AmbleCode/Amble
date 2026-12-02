import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { selectableLineIds } from "./diff-model";
import type { GitToolsModel, GitToolsState } from "./model";
import type { GitConfirmation } from "./operation-sheet";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function GitLineActions({
  state,
  model,
  enabled,
  selecting,
  onSelecting,
  confirm,
}: {
  state: GitToolsState;
  model: GitToolsModel;
  enabled: boolean;
  selecting: boolean;
  onSelecting: (value: boolean) => void;
  confirm: (value: GitConfirmation) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const diff = state.diff;
  const file = state.snapshot?.files.find((item) => item.path === state.selectedPath);
  const conflict = !!file?.conflict;
  const ready =
    enabled && state.diffLoad === "loaded" && !!diff && diff.side === state.side && !conflict;
  const discardReady = ready && !!file && (file.indexStatus === "?" || !!diff?.text);
  const availableIds = useMemo(
    () => (diff && !state.lineSelectionUnavailable ? selectableLineIds(diff) : []),
    [diff, state.lineSelectionUnavailable],
  );
  const canSelect =
    state.lineSelectionSupported || (state.discardSupported && state.side === "working");
  const toggleSelecting = useCallback(() => {
    if (selecting) model.clearLineSelection();
    onSelecting(!selecting);
  }, [selecting, onSelecting, model]);
  const clear = useCallback(() => model.clearLineSelection(), [model]);
  const stage = useCallback(() => {
    const current = model.getState();
    if (!current.diff || !current.selectedLineIds.length || !current.lineSelectionSupported) return;
    void model.execute({
      kind: current.side === "working" ? "stageLines" : "unstageLines",
      path: current.diff.path,
      diffToken: current.diff.diffToken,
      lineIds: [...current.selectedLineIds],
    });
  }, [model]);
  const discardLines = useCallback(() => {
    const current = model.getState();
    if (
      !current.diff ||
      !current.snapshot ||
      current.side !== "working" ||
      !current.selectedLineIds.length ||
      !current.discardSupported
    )
      return;
    const untracked =
      current.snapshot.files.find((item) => item.path === current.diff?.path)?.indexStatus === "?";
    confirm({
      operation: {
        kind: "discardLines",
        path: current.diff.path,
        diffToken: current.diff.diffToken,
        lineIds: [...current.selectedLineIds],
        confirm: true,
      },
      snapshot: current.snapshot,
      title: copy("Discard selected lines"),
      message: copy(
        "File: {{path}}. Selected lines: {{count}}. Discard these working changes. Unselected working text and staged changes stay intact. This cannot be undone here.",
        { path: current.diff.path, count: current.selectedLineIds.length },
      ),
      ...(untracked
        ? {
            acknowledgement: copy(
              "I understand the selected text in this untracked file will be permanently removed and cannot be recovered from Git.",
            ),
          }
        : {}),
    });
  }, [model, confirm, copy]);
  const discardFile = useCallback(() => {
    const current = model.getState();
    if (
      !current.diff ||
      !current.snapshot ||
      current.side !== "working" ||
      !current.discardSupported
    )
      return;
    const selected = current.snapshot.files.find((item) => item.path === current.diff?.path);
    if (!selected || selected.conflict || (!current.diff.text && selected.indexStatus !== "?"))
      return;
    const untracked =
      selected?.indexStatus === "?" ||
      (selected?.workingStatus === "?" && selected.indexStatus === " ");
    confirm({
      operation: {
        kind: "discardFile",
        path: current.diff.path,
        diffToken: current.diff.diffToken,
        confirm: true,
      },
      snapshot: current.snapshot,
      title: copy(untracked ? "Delete untracked file" : "Discard working file changes"),
      message: copy(
        untracked
          ? "Permanently delete the untracked file {{path}}. Git has no saved version to recover. No directories are recursively removed."
          : "Restore {{path}} from the current index. Staged changes stay intact; uncommitted working edits in this file will be lost.",
        { path: current.diff.path },
      ),
      ...(untracked
        ? {
            acknowledgement: copy(
              "I understand this untracked file will be permanently deleted and cannot be recovered from Git.",
            ),
          }
        : {}),
    });
  }, [model, confirm, copy]);
  if (!canSelect && !(state.discardSupported && state.side === "working")) return null;
  return (
    <View style={styles.stack}>
      <LineControls
        state={state}
        ready={ready}
        discardReady={discardReady}
        canSelect={canSelect}
        available={availableIds.length > 0}
        selecting={selecting}
        size={size}
        toggleSelecting={toggleSelecting}
        discardFile={discardFile}
        conflict={conflict}
      />
      {selecting && canSelect ? (
        <SelectedLineToolbar
          state={state}
          ready={ready}
          size={size}
          stage={stage}
          discard={discardLines}
          clear={clear}
        />
      ) : null}
    </View>
  );
}
function LineControls({
  state,
  ready,
  discardReady,
  canSelect,
  available,
  selecting,
  size,
  toggleSelecting,
  discardFile,
  conflict,
}: {
  state: GitToolsState;
  ready: boolean;
  discardReady: boolean;
  canSelect: boolean;
  available: boolean;
  selecting: boolean;
  size: "sm" | "md";
  toggleSelecting: () => void;
  discardFile: () => void;
  conflict: boolean;
}) {
  const copy = useGitToolsCopy();
  return (
    <>
      <View style={styles.actions}>
        {canSelect && available ? (
          <Button
            size={size}
            variant="outline"
            onPress={toggleSelecting}
            disabled={!ready}
            testID="git-tools-select-lines"
          >
            {copy(selecting ? "Finish selecting" : "Select lines")}
          </Button>
        ) : null}
        {state.discardSupported && state.side === "working" ? (
          <Button
            size={size}
            variant="outline"
            onPress={discardFile}
            disabled={!discardReady}
            testID="git-tools-discard-file"
          >
            {copy("Discard file…")}
          </Button>
        ) : null}
      </View>
      {conflict && state.discardSupported ? (
        <Text style={styles.muted}>{copy("Discard is unavailable for conflicted files.")}</Text>
      ) : null}
      {canSelect && ready && !available && state.diff?.text ? (
        <Text style={styles.muted}>
          {copy(
            "Line selection is unavailable for this diff. Use the supported file or hunk actions.",
          )}
        </Text>
      ) : null}
    </>
  );
}
function SelectedLineToolbar({
  state,
  ready,
  size,
  stage,
  discard,
  clear,
}: {
  state: GitToolsState;
  ready: boolean;
  size: "sm" | "md";
  stage: () => void;
  discard: () => void;
  clear: () => void;
}) {
  const copy = useGitToolsCopy();
  const count = state.selectedLineIds.length;
  return (
    <>
      <Text style={styles.muted} accessibilityLiveRegion="polite">
        {copy("Selected lines: {{count}}", { count })}
      </Text>
      {!count ? (
        <Text style={styles.muted}>
          {copy("Select changed lines to choose an action. Context lines are read-only.")}
        </Text>
      ) : null}
      <View style={styles.actions}>
        {state.lineSelectionSupported ? (
          <Button
            size={size}
            variant="outline"
            onPress={stage}
            disabled={!ready || !count}
            testID="git-tools-stage-lines"
          >
            {copy(state.side === "working" ? "Stage selected lines" : "Unstage selected lines")}
          </Button>
        ) : null}
        {state.discardSupported && state.side === "working" ? (
          <Button
            size={size}
            variant="outline"
            onPress={discard}
            disabled={!ready || !count}
            testID="git-tools-discard-lines"
          >
            {copy("Discard selected lines…")}
          </Button>
        ) : null}
        <Button size={size} variant="ghost" onPress={clear} disabled={!count || state.pending}>
          {copy("Clear selection")}
        </Button>
      </View>
    </>
  );
}
