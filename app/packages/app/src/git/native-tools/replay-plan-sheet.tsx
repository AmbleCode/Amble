import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type {
  GitReplayPreview,
  GitReplayState,
  GitToolsOperation,
} from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useGitToolsCopy } from "./use-copy";
import { replayFoldReason, type GitReplayDraft, type GitReplayDraftRow } from "./replay-draft";
import { replayActionReason } from "./replay-actions";
import { gitToolsStyles as styles } from "./styles";
interface Editors {
  summary: EditingTextInputHandle | null;
  body: EditingTextInputHandle | null;
}
const actions = ["pick", "reword", "edit", "squash", "fixup", "drop"] as const;
const actionLabels = {
  pick: "Pick",
  reword: "Reword",
  edit: "Edit",
  squash: "Squash",
  fixup: "Fixup",
  drop: "Drop",
};
function ReplayRow({
  row,
  source,
  model,
  rows,
  disabled,
  register,
}: {
  row: GitReplayDraftRow;
  source: GitReplayPreview["commits"][number];
  model: GitReplayDraft;
  rows: readonly GitReplayDraftRow[];
  disabled: boolean;
  register: (id: string, field: keyof Editors, editor: EditingTextInputHandle | null) => void;
}) {
  const copy = useGitToolsCopy();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const index = rows.findIndex((item) => item.commitId === row.commitId);
  const foldReason = replayFoldReason(rows, row.commitId);
  const options = useMemo(
    () =>
      actions.map((kind) => ({
        id: kind,
        value: kind,
        label: copy(actionLabels[kind]),
        disabled: disabled || (!!foldReason && (kind === "squash" || kind === "fixup")),
      })),
    [copy, disabled, foldReason],
  );
  const display = useMemo(() => ({ label: copy(actionLabels[row.kind]) }), [copy, row.kind]);
  const choose = useCallback(
    (kind: GitReplayDraftRow["kind"]) => model.edit(row.commitId, { kind }),
    [model, row.commitId],
  );
  const up = useCallback(() => {
    model.move(row.commitId, -1);
  }, [model, row.commitId]);
  const down = useCallback(() => {
    model.move(row.commitId, 1);
  }, [model, row.commitId]);
  const summary = useCallback(
    (value: string) => model.edit(row.commitId, { summary: value }),
    [model, row.commitId],
  );
  const body = useCallback(
    (value: string) => model.edit(row.commitId, { body: value }),
    [model, row.commitId],
  );
  const summaryRef = useCallback(
    (editor: EditingTextInputHandle | null) => register(row.commitId, "summary", editor),
    [register, row.commitId],
  );
  const bodyRef = useCallback(
    (editor: EditingTextInputHandle | null) => register(row.commitId, "body", editor),
    [register, row.commitId],
  );
  return (
    <View style={styles.stack} testID={`git-replay-step-${row.commitId}`}>
      <Text
        style={row.kind === "drop" ? styles.replayDropped : styles.name}
        selectable
      >{`${source.oid.slice(0, 7)} · ${source.summary}`}</Text>
      <SelectField
        field={false}
        label={copy("Replay action")}
        title={copy("Replay action")}
        value={row.kind}
        options={options}
        selectedDisplay={display}
        onChange={choose}
        placeholder=""
        emptyText=""
        size={size}
      />
      <View style={styles.actions}>
        <Button size={size} variant="ghost" onPress={up} disabled={disabled || index === 0}>
          {copy("Move up")}
        </Button>
        <Button
          size={size}
          variant="ghost"
          onPress={down}
          disabled={disabled || index === rows.length - 1}
        >
          {copy("Move down")}
        </Button>
      </View>
      {foldReason ? <Text style={styles.muted}>{copy(foldReason)}</Text> : null}
      {row.kind === "reword" || row.kind === "squash" ? (
        <>
          <Field label={copy("Summary")}>
            <FormTextInput
              ref={summaryRef}
              initialValue={row.summary}
              onChangeText={summary}
              editable={!disabled}
              accessibilityLabel={copy("Summary")}
              testID={`git-replay-summary-${row.commitId}`}
            />
          </Field>
          <Field label={copy("Description")}>
            <FormTextInput
              ref={bodyRef}
              initialValue={row.body}
              onChangeText={body}
              editable={!disabled}
              multiline
              accessibilityLabel={copy("Description")}
              testID={`git-replay-body-${row.commitId}`}
            />
          </Field>
        </>
      ) : null}
    </View>
  );
}
export function GitReplayPlanSheet({
  preview,
  model,
  visible,
  pending,
  available,
  scopeLabel,
  saved,
  runtimeSupported,
  notice,
  onClose,
  onSave,
  onStart,
}: {
  preview: GitReplayPreview;
  model: GitReplayDraft;
  visible: boolean;
  pending: boolean;
  available: boolean;
  scopeLabel: string;
  saved: GitReplayState | null;
  runtimeSupported: boolean;
  notice: string | null;
  onClose: () => void;
  onSave: (operation: GitToolsOperation) => Promise<boolean>;
  onStart: (state: GitReplayState) => void;
}) {
  const copy = useGitToolsCopy();
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const editors = useRef(new Map<string, Editors>());
  const register = useCallback(
    (id: string, field: keyof Editors, editor: EditingTextInputHandle | null) => {
      const current = editors.current.get(id) ?? { summary: null, body: null };
      editors.current.set(id, { ...current, [field]: editor });
    },
    [],
  );
  const save = useCallback(() => {
    const exact = model.getState().rows.map((row) => {
      const refs = editors.current.get(row.commitId);
      return {
        commitId: row.commitId,
        kind: row.kind,
        summary: refs?.summary?.getText() ?? row.summary,
        body: refs?.body?.getText() ?? row.body,
      };
    });
    const operation = model.operation(exact);
    if (operation && available && !pending) void onSave(operation);
  }, [model, available, pending, onSave]);
  const start = useCallback(() => {
    if (saved) onStart(saved);
  }, [saved, onStart]);
  const header = useMemo(
    () => ({
      title: copy("Review commit rewrite"),
      subtitle: (
        <Text
          style={styles.muted}
        >{`${scopeLabel} · ${preview.branch} → ${preview.ontoOid.slice(0, 7)}`}</Text>
      ),
    }),
    [copy, scopeLabel, preview.branch, preview.ontoOid],
  );
  const savedPlan = saved?.plan;
  const startReason = saved
    ? replayActionReason(saved, "start", { plans: true, runtime: runtimeSupported })
    : null;
  const footer = useMemo(
    () => (
      <View style={[styles.footer, styles.replaySheetFooter]}>
        <Text style={styles.muted}>
          {copy(
            "{{rewritten}} commits will be rewritten, {{dropped}} dropped, {{edited}} edited.",
            { rewritten: state.rewritten, dropped: state.dropped, edited: state.edited },
          )}
        </Text>
        <Text style={styles.muted}>
          {copy(
            "Save persists the plan on this computer. Git commits and files change only when you Start.",
          )}
        </Text>
        {state.error || notice ? (
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {copy(state.error ?? notice ?? "")}
          </Text>
        ) : null}
        {!preview.runtime.available ? (
          <Text style={styles.muted}>
            {copy(
              preview.runtime.reasonCode ??
                "The qualified replay runtime is unavailable on this computer.",
            )}
          </Text>
        ) : null}
        {!available && !pending ? (
          <Text style={styles.muted}>
            {copy("Connect and refresh the repository before continuing.")}
          </Text>
        ) : null}
        {savedPlan && startReason ? <Text style={styles.muted}>{copy(startReason)}</Text> : null}
        <View style={styles.actions}>
          <Button variant="ghost" onPress={onClose} disabled={pending}>
            {copy("Cancel")}
          </Button>
          {savedPlan && runtimeSupported ? (
            <Button
              onPress={start}
              disabled={!available || pending || !saved?.allowedActions.includes("start")}
              testID="git-replay-start-review"
            >
              {copy("Review Start")}
            </Button>
          ) : null}
          {!savedPlan ? (
            <Button
              onPress={save}
              disabled={!available || pending || !!state.error}
              loading={pending}
              testID="git-replay-save"
            >
              {copy("Save plan")}
            </Button>
          ) : null}
        </View>
      </View>
    ),
    [
      copy,
      state.rewritten,
      state.dropped,
      state.edited,
      state.error,
      notice,
      preview.runtime.available,
      preview.runtime.reasonCode,
      onClose,
      pending,
      savedPlan,
      startReason,
      runtimeSupported,
      available,
      saved?.allowedActions,
      start,
      save,
    ],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="git-replay-plan-sheet"
    >
      <Text style={[styles.muted, styles.stack]}>
        {copy(
          "Replay order: oldest at the top. Dropped commits stay visible. A recovery branch keeps the starting tip.",
        )}
      </Text>
      {preview.startBlockedBy.map((reason) => (
        <Text key={reason} style={[styles.muted, styles.stack]}>
          {copy(reason)}
        </Text>
      ))}
      {savedPlan ? (
        <SavedReplayRows plan={savedPlan} />
      ) : (
        state.rows.map((row) => {
          const source = preview.commits.find((commit) => commit.commitId === row.commitId);
          return source ? (
            <ReplayRow
              key={row.commitId}
              row={row}
              source={source}
              rows={state.rows}
              model={model}
              disabled={pending || !!savedPlan}
              register={register}
            />
          ) : null;
        })
      )}
    </AdaptiveModalSheet>
  );
}
export function SavedReplayRows({ plan }: { plan: NonNullable<GitReplayState["plan"]> }) {
  const copy = useGitToolsCopy();
  return (
    <View testID="git-replay-saved-review">
      <Text style={[styles.muted, styles.stack]} selectable>
        {copy("{{branch}} · {{head}} → onto {{onto}}", {
          branch: plan.branch,
          head: plan.originalHead.slice(0, 7),
          onto: plan.ontoOid.slice(0, 7),
        })}
      </Text>
      <Text style={[styles.muted, styles.stack]}>
        {copy("{{count}} commits in this saved plan", { count: plan.steps.length })}
      </Text>
      <Text style={[styles.muted, styles.stack]}>
        {copy("A recovery branch keeps the starting tip when the rewrite begins.")}
      </Text>
      {plan.steps.map((step) => (
        <View key={step.commitId} style={styles.stack}>
          <Text
            style={step.kind === "drop" ? styles.replayDropped : styles.name}
            selectable
          >{`${step.oid.slice(0, 7)} · ${copy(actionLabels[step.kind])}`}</Text>
          <Text style={[styles.text, styles.replaySheetText]} selectable>
            {step.summary ?? copy("Subject unavailable")}
          </Text>
          {step.body ? (
            <Text style={styles.muted} selectable>
              {step.body}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
