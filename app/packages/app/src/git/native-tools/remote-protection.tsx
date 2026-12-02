import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import { GitConfirmationSheet, type GitConfirmation } from "./operation-sheet";
import type { RemoteProtectionReview, RemoteProtectionStatus } from "./remote-protection-model";
import { useRemoteProtectionForm } from "./remote-protection-runtime";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
import { remoteProtectionPresentation } from "./remote-policy-presentation";

export function GitRemoteProtection({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
  available,
  tag = false,
}: {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  available: boolean;
  tag?: boolean;
}) {
  const presentation = remoteProtectionPresentation(tag);
  const copy = useGitToolsCopy(),
    { form, connected, active } = useRemoteProtectionForm(
      serverId,
      workspaceId,
      model,
      enabled,
      tag,
    );
  const testId = presentation.testId;
  const draft = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const remoteEditor = useRef<EditingTextInputHandle>(null),
    refEditor = useRef<EditingTextInputHandle>(null);
  const [confirmation, setConfirmation] = useState<GitConfirmation | null>(null);
  const [selected, setSelected] = useState<RemoteProtectionReview | null>(null);
  const readEditors = useCallback(() => {
    if (remoteEditor.current) form.setField("remote", remoteEditor.current.getText());
    if (refEditor.current) form.setField("ref", refEditor.current.getText());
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
  const changeStatus = useCallback(
    (value: RemoteProtectionStatus) => form.setStatus(value),
    [form],
  );
  const inspect = useCallback(() => {
    readEditors();
    void form.inspect();
  }, [form, readEditors]);
  const label = useCallback(
    (status: "unknown" | RemoteProtectionStatus) => {
      if (status === "unknown") return copy("Unknown protection");
      return copy(status === "protected" ? "Protected" : "Unprotected");
    },
    [copy],
  );
  const options = useMemo(
    () =>
      (["protected", "unprotected"] as const).map((status) => ({
        id: status,
        value: status,
        label: label(status),
        testID: `${testId}-choice-${status}`,
      })),
    [label, testId],
  );
  const selectedDisplay = useMemo(() => ({ label: label(draft.status) }), [label, draft.status]);
  const review = useCallback(() => {
    readEditors();
    const selection = form.selectReview();
    if (!selection) return;
    setSelected(selection);
    setConfirmation({
      title: copy(presentation.submit),
      message: copy(presentation.effect, {
        ref: selection.page.ref,
        oid: selection.page.remoteOid,
        remote: selection.page.remote,
        destination: selection.page.destinationIdentity,
        status: label(selection.status),
      }),
      operation: {
        kind: presentation.operationKind,
        projectId: selection.page.projectId,
        remote: selection.page.remote,
        ref: selection.page.ref,
        destinationIdentity: selection.page.destinationIdentity,
        remoteOid: selection.page.remoteOid,
        status: selection.status,
        expectedRevision: selection.page.revision,
        reviewToken: selection.page.reviewToken,
        confirm: true,
      },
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
  }, [readEditors, form, copy, label, model, presentation]);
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
      const completed = await form.save(selected);
      if (completed) setConfirmation(null);
      return completed;
    },
    [confirmation, selected, form],
  );
  const close = useCallback(() => setConfirmation(null), []);
  const problem = draft.review ? form.check(draft.review) : null;
  const diagnostic = draft.diagnostic ?? problem ?? form.unavailable();
  if (!available) return null;
  return (
    <View style={styles.stack} testID={testId}>
      <Text style={styles.name}>{copy(presentation.title)}</Text>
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
      <Field label={copy(presentation.refLabel)} hint={copy(presentation.refHint)}>
        <FormTextInput
          ref={bindRefEditor}
          initialValue={draft.ref}
          onChangeText={changeRef}
          editable={!draft.pending}
          accessibilityLabel={copy(presentation.refLabel)}
          testID={`${testId}-ref`}
        />
      </Field>
      <SelectField
        label={copy("Protection decision")}
        value={draft.status}
        selectedDisplay={selectedDisplay}
        options={options}
        onChange={changeStatus}
        placeholder={copy("Protection decision")}
        emptyText={copy("Protection decision")}
        searchable={false}
        disabled={draft.pending}
        triggerTestID={`${testId}-status`}
      />
      {draft.review ? (
        <Text style={styles.muted} testID={`${testId}-observed`}>
          {copy("Observed protection: {{status}}", { status: label(draft.review.page.status) })}
        </Text>
      ) : null}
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
          {copy("Inspect remote protection")}
        </Button>
        <Button
          size="sm"
          disabled={!draft.review || !!problem || draft.pending}
          onPress={review}
          testID={`${testId}-review`}
        >
          {copy("Review protection change")}
        </Button>
      </View>
      {confirmation ? (
        <GitConfirmationSheet
          confirmation={confirmation}
          visible={active}
          pending={draft.pending}
          enabled={enabled}
          scopeLabel={copy(presentation.title)}
          notice={state.notice}
          onClose={close}
          execute={execute}
        />
      ) : null}
    </View>
  );
}
