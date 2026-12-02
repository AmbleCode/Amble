import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { GitToolsOperationSchema, type GitReplayState } from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { gitCommitDrafts } from "./drafts";
import { replayActionOperation } from "./replay-actions";
import type { GitToolsModel } from "./model";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitReplayEditSheet({
  current,
  model,
  visible,
  enabled,
  runtimeSupported,
  draftKey,
  receive,
  onClose,
}: {
  current: GitReplayState;
  model: GitToolsModel;
  visible: boolean;
  enabled: boolean;
  runtimeSupported: boolean;
  draftKey: string;
  receive: (state: GitReplayState) => void;
  onClose: () => void;
}) {
  const copy = useGitToolsCopy();
  const [draft, setDraft] = useState(() => {
    const saved = gitCommitDrafts.read(draftKey);
    return saved.summary || saved.body
      ? saved
      : {
          summary: current.editMessage?.summary ?? "",
          body: current.editMessage?.body ?? "",
          amend: false,
        };
  });
  const [error, setError] = useState<string | null>(null);
  const summaryInput = useRef<EditingTextInputHandle>(null);
  const bodyInput = useRef<EditingTextInputHandle>(null);
  const summary = useCallback(
    (value: string) =>
      setDraft((previous) => {
        const next = { ...previous, summary: value };
        gitCommitDrafts.save(draftKey, next);
        return next;
      }),
    [draftKey],
  );
  const body = useCallback(
    (value: string) =>
      setDraft((previous) => {
        const next = { ...previous, body: value };
        gitCommitDrafts.save(draftKey, next);
        return next;
      }),
    [draftKey],
  );
  const submit = useCallback(async () => {
    const exact = {
      summary: summaryInput.current?.getText() ?? draft.summary,
      body: bodyInput.current?.getText() ?? draft.body,
    };
    gitCommitDrafts.save(draftKey, { ...exact, amend: false });
    const operation = replayActionOperation(
      current,
      "edit-commit",
      { plans: true, runtime: runtimeSupported },
      exact,
    );
    if (!operation || !GitToolsOperationSchema.safeParse(operation).success) {
      setError(
        "Enter a nonblank, single-line summary of up to 500 characters and a body of up to 20,000 characters.",
      );
      return;
    }
    if (!enabled) return;
    if (await model.execute(operation, model.getState().snapshot, true, receive)) {
      gitCommitDrafts.save(draftKey, { summary: "", body: "", amend: false });
      onClose();
    }
  }, [
    draft.summary,
    draft.body,
    draftKey,
    current,
    runtimeSupported,
    enabled,
    model,
    receive,
    onClose,
  ]);
  const header = useMemo(() => ({ title: copy("Commit replay edits") }), [copy]);
  const pending = model.getState().pending;
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        <Text style={styles.muted}>
          {copy("Only the current index is committed. This does not stage other changes.")}
        </Text>
        {error ? (
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {copy(error)}
          </Text>
        ) : null}
        {!enabled ? (
          <Text style={styles.muted}>
            {copy("Connect and refresh the repository before continuing.")}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button variant="ghost" onPress={onClose} disabled={pending}>
            {copy("Cancel")}
          </Button>
          <Button
            onPress={submit}
            disabled={!enabled || pending || !draft.summary.trim()}
            loading={pending}
            testID="git-replay-edit-submit"
          >
            {copy("Commit changes")}
          </Button>
        </View>
      </View>
    ),
    [copy, error, enabled, onClose, pending, submit, draft.summary],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={onClose}
      header={header}
      footer={footer}
      testID="git-replay-edit-sheet"
    >
      <View style={styles.stack}>
        <Text style={styles.muted}>
          {copy("{{count}} staged files", { count: model.getState().snapshot?.stagedCount ?? 0 })}
        </Text>
        <Field label={copy("Summary")}>
          <FormTextInput
            ref={summaryInput}
            initialValue={draft.summary}
            onChangeText={summary}
            editable={!pending}
            accessibilityLabel={copy("Summary")}
          />
        </Field>
        <Field label={copy("Description")}>
          <FormTextInput
            ref={bodyInput}
            initialValue={draft.body}
            onChangeText={body}
            editable={!pending}
            multiline
            accessibilityLabel={copy("Description")}
          />
        </Field>
      </View>
    </AdaptiveModalSheet>
  );
}
