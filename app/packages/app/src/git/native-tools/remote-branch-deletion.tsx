import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import { GitConfirmationSheet, type GitConfirmation } from "./operation-sheet";
import {
  reviewedRemoteBranchOperation,
  type RemoteBranchDeletionReview,
} from "./remote-branch-deletion-model";
import { useRemoteBranchDeletionForm } from "./remote-branch-deletion-runtime";
import { useGitToolsCopy } from "./use-copy";
import type {
  GitToolsRemoteBranchCleanup,
  GitToolsRemoteBranchDeletion,
  GitToolsRemoteTagDeletion,
} from "@getpaseo/protocol/git-tools";
import { gitToolsStyles as styles } from "./styles";
import { remoteDeletionPresentation } from "./remote-policy-presentation";

export function GitRemoteBranchDeletion({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
  available,
  cleanup = false,
  tag = false,
}: {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  available: boolean;
  cleanup?: boolean;
  tag?: boolean;
}) {
  const presentation = remoteDeletionPresentation(cleanup, tag);
  const copy = useGitToolsCopy(),
    { form, connected, active } = useRemoteBranchDeletionForm(
      serverId,
      workspaceId,
      model,
      enabled,
      cleanup,
      tag,
    );
  const draft = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const remoteEditor = useRef<EditingTextInputHandle>(null),
    refEditor = useRef<EditingTextInputHandle>(null),
    baseEditor = useRef<EditingTextInputHandle>(null);
  const [confirmation, setConfirmation] = useState<GitConfirmation | null>(null);
  const [selected, setSelected] = useState<RemoteBranchDeletionReview | null>(null);
  const readEditors = useCallback(() => {
    if (remoteEditor.current) form.setField("remote", remoteEditor.current.getText());
    if (refEditor.current) form.setField("ref", refEditor.current.getText());
    if (baseEditor.current) form.setField("baseRef", baseEditor.current.getText());
  }, [form]);
  const bindRemoteEditor = useCallback(
    (editor: EditingTextInputHandle | null) => {
      if (!editor && tag && remoteEditor.current)
        form.setField("remote", remoteEditor.current.getText());
      remoteEditor.current = editor;
    },
    [form, tag],
  );
  const bindRefEditor = useCallback(
    (editor: EditingTextInputHandle | null) => {
      if (!editor && tag && refEditor.current) form.setField("ref", refEditor.current.getText());
      refEditor.current = editor;
    },
    [form, tag],
  );
  useEffect(() => {
    if (!available) setConfirmation(null);
  }, [available]);
  useEffect(() => {
    if (!available || !active || !draft.review) return;
    const review = draft.review;
    const timer = setTimeout(
      () => form.expire(review),
      Math.max(0, Date.parse(review.page.expiresAt) - Date.now()) + 1,
    );
    return () => clearTimeout(timer);
  }, [available, active, draft.review, form]);
  const changeRemote = useCallback((value: string) => form.setField("remote", value), [form]);
  const changeRef = useCallback((value: string) => form.setField("ref", value), [form]);
  const changeBase = useCallback((value: string) => form.setField("baseRef", value), [form]);
  const inspect = useCallback(() => {
    readEditors();
    void form.inspect();
  }, [form, readEditors]);
  const review = useCallback(() => {
    readEditors();
    const selection = form.selectReview();
    if (!selection) return;
    setSelected(selection);
    setConfirmation({
      title: copy(presentation.submit),
      acknowledgement: tag ? copy("I understand this deletes the selected remote tag.") : undefined,
      message: copy(presentation.effect, {
        baseRef: selection.page.purpose === "remote-branch-cleanup" ? selection.page.baseRef : "",
        baseOid:
          selection.page.purpose === "remote-branch-cleanup" ? (selection.page.baseOid ?? "") : "",
        ref: selection.page.ref,
        oid: selection.page.remoteOid,
        remote: selection.page.remote,
        destination: selection.page.destinationIdentity,
        revision: selection.page.revision,
      }),
      operation: reviewedRemoteBranchOperation(selection),
      snapshot: selection.guard,
      eligibility: {
        expiresAtMs: Date.parse(selection.page.expiresAt),
        check: () => form.check(selection),
        subscribe: (listener) => {
          const stops = [
            form.subscribe(listener),
            model.subscribe(listener),
            useSessionStore.subscribe(listener),
          ];
          return () => stops.forEach((stop) => stop());
        },
      },
    });
  }, [readEditors, form, copy, model, presentation, tag]);
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard) => {
      if (
        !confirmation ||
        !selected ||
        operation !== confirmation.operation ||
        guard?.head !== selected.guard.head ||
        guard.stateToken !== selected.guard.stateToken
      )
        return false;
      const completed = await form.remove(selected);
      if (completed) setConfirmation(null);
      return completed;
    },
    [confirmation, selected, form],
  );
  const close = useCallback(() => setConfirmation(null), []);
  const problem = draft.review ? form.check(draft.review) : null;
  const diagnostic = draft.diagnostic ?? problem ?? form.unavailable();
  const testId = presentation.testId;
  const title = copy(presentation.title);
  if (!available) return null;
  return (
    <View style={styles.stack} testID={testId}>
      <Text style={styles.name}>{title}</Text>
      <Text style={styles.muted}>{copy(presentation.help)}</Text>
      <Field label={copy("Remote name")}>
        <FormTextInput
          ref={bindRemoteEditor}
          initialValue={draft.remote}
          onChangeText={changeRemote}
          editable={!draft.pending}
          accessibilityLabel={copy("Remote name")}
          testID={`${testId}-remote`}
        />
      </Field>
      <Field
        label={copy(tag ? "Full tag ref" : "Full remote branch ref")}
        hint={copy(tag ? "For example, refs/tags/v1.0.0" : "For example, refs/heads/topic")}
      >
        <FormTextInput
          ref={bindRefEditor}
          initialValue={draft.ref}
          onChangeText={changeRef}
          editable={!draft.pending}
          accessibilityLabel={copy(tag ? "Full tag ref" : "Full remote branch ref")}
          testID={`${testId}-ref`}
        />
      </Field>
      {cleanup ? (
        <Field
          label={copy("Full remote base branch ref")}
          hint={copy("For example, refs/heads/main")}
        >
          <FormTextInput
            ref={baseEditor}
            initialValue={draft.baseRef}
            onChangeText={changeBase}
            editable={!draft.pending}
            accessibilityLabel={copy("Full remote base branch ref")}
            testID="git-remote-cleanup-base"
          />
        </Field>
      ) : null}
      <RemoteBranchObservation observation={draft.observation} testId={testId} />
      {diagnostic ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite" testID={`${testId}-diagnostic`}>
          {diagnostic}
          {": "}
          {copy(presentation.retry)}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="outline"
          disabled={!enabled || !connected || draft.pending}
          onPress={inspect}
          testID={`${testId}-inspect`}
        >
          {copy(presentation.inspect)}
        </Button>
        <Button
          size="sm"
          variant="destructive"
          disabled={!draft.review || !!problem || draft.pending}
          onPress={review}
          testID={`${testId}-review`}
        >
          {copy(presentation.review)}
        </Button>
      </View>
      {confirmation ? (
        <GitConfirmationSheet
          confirmation={confirmation}
          visible={active}
          pending={draft.pending}
          enabled={enabled}
          scopeLabel={title}
          notice={state.notice}
          onClose={close}
          execute={execute}
        />
      ) : null}
    </View>
  );
}

function RemoteBranchObservation({
  observation,
  testId,
}: {
  observation:
    | GitToolsRemoteBranchDeletion
    | GitToolsRemoteBranchCleanup
    | GitToolsRemoteTagDeletion
    | null;
  testId: string;
}) {
  const copy = useGitToolsCopy();
  if (!observation) return null;
  const observed = observation.status;
  const status =
    observed === "unknown"
      ? copy("Unknown protection")
      : copy(observed === "protected" ? "Protected" : "Unprotected");
  return (
    <View style={styles.stack}>
      <Text style={styles.muted} testID={`${testId}-observed`}>
        {observation.remoteOid
          ? copy("Observed protection: {{status}}", { status })
          : copy(
              observation.purpose === "remote-tag-deletion"
                ? "Remote tag is absent."
                : "Remote branch is absent.",
            )}
      </Text>
      {observation?.purpose === "remote-branch-cleanup" ? (
        <Text style={styles.muted} testID="git-remote-cleanup-eligibility">
          {copy(
            {
              ready: "This branch is merged into the selected remote base.",
              "branch-absent": "Remote branch is absent.",
              "base-absent": "Remote base branch is absent.",
              "base-is-candidate": "The candidate branch cannot be its own base.",
              "protection-unknown": "Unknown protection",
              protected: "Protected",
              "objects-unavailable":
                "Commit objects are unavailable locally. Inspect again after obtaining the required commits through the existing Fetch workflow.",
              "not-merged": "This branch is not proven merged into the selected remote base.",
            }[observation.eligibility],
          )}{" "}
          {observation.baseRef}
          {" ("}
          {observation.baseOid ?? "—"}
          {")"}
        </Text>
      ) : null}
    </View>
  );
}
