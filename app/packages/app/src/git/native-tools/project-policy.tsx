import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useSessionStore } from "@/stores/session-store";
import type { GitToolsModel, GitToolsState } from "./model";
import { GitConfirmationSheet, type GitConfirmation } from "./operation-sheet";
import type { ProjectPolicyReview, ProjectPolicyStatus } from "./project-policy-model";
import { useProjectPolicyForm } from "./project-policy-runtime";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";

export function GitProjectPolicy({
  serverId,
  workspaceId,
  model,
  state,
  enabled,
  available,
}: {
  serverId: string;
  workspaceId: string;
  model: GitToolsModel;
  state: GitToolsState;
  enabled: boolean;
  available: boolean;
}) {
  const copy = useGitToolsCopy(),
    size = useIsCompactFormFactor() ? "md" : "sm";
  const { form, connected, active } = useProjectPolicyForm(serverId, workspaceId, model, enabled);
  const draft = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const editor = useRef<EditingTextInputHandle>(null);
  const [selected, setSelected] = useState<{
    review: ProjectPolicyReview;
    confirmation: GitConfirmation;
  } | null>(null);
  const readEditor = useCallback(() => {
    if (editor.current) form.setRef(editor.current.getText());
  }, [form]);
  const label = useCallback(
    (status: ProjectPolicyStatus) => {
      if (status === "unknown") return copy("Unknown protection");
      return copy(status === "protected" ? "Protected" : "Unprotected");
    },
    [copy],
  );
  const options = useMemo(
    () =>
      (["protected", "unprotected", "unknown"] as const).map((status) => ({
        id: status,
        value: status,
        label: label(status),
        testID: `git-project-policy-choice-${status}`,
      })),
    [label],
  );
  const display = useMemo(() => ({ label: label(draft.status) }), [label, draft.status]);
  const inspect = useCallback(() => {
    readEditor();
    void form.inspect();
  }, [readEditor, form]);
  const review = useCallback(() => {
    readEditor();
    const selection = form.selectReview();
    if (!selection) return;
    const confirmation: GitConfirmation = {
      title: copy("Save local branch protection"),
      message: copy(
        "Mark {{ref}} in project {{project}} as {{status}}. Protected or unknown decisions block local deletion and renaming, including renaming to this name.",
        { ref: selection.ref, project: selection.page.projectId, status: label(selection.status) },
      ),
      operation: selection.operation,
      snapshot: selection.guard,
      eligibility: {
        expiresAtMs: selection.expiresAtMs,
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
    };
    setSelected({ review: selection, confirmation });
  }, [readEditor, form, copy, label, model]);
  const execute = useCallback<GitToolsModel["execute"]>(
    async (operation, guard) => {
      readEditor();
      if (
        !selected ||
        operation !== selected.confirmation.operation ||
        guard?.head !== selected.review.guard.head ||
        guard.stateToken !== selected.review.guard.stateToken
      )
        return false;
      const completed = await form.save(selected.review);
      if (completed) setSelected(null);
      return completed;
    },
    [readEditor, selected, form],
  );
  const close = useCallback(() => setSelected(null), []);
  const changeRef = useCallback((value: string) => form.setRef(value), [form]);
  const changeStatus = useCallback((value: ProjectPolicyStatus) => form.setStatus(value), [form]);
  const problem = draft.review ? form.check(draft.review) : null,
    diagnostic = draft.diagnostic ?? problem ?? form.unavailable();
  if (!available) return null;
  return (
    <View style={styles.stack} testID="git-project-policy">
      <Text style={styles.name}>{copy("Local branch protection")}</Text>
      <Text style={styles.muted}>
        {copy(
          "Full Access decisions apply to local deletion and renaming in this project. Remote protection is managed separately.",
        )}
      </Text>
      <Field label={copy("Full local branch ref")} hint={copy("For example, refs/heads/topic")}>
        <FormTextInput
          ref={editor}
          size={size}
          initialValue={draft.ref}
          onChangeText={changeRef}
          editable={!draft.pending}
          accessibilityLabel={copy("Full local branch ref")}
          testID="git-project-policy-ref"
        />
      </Field>
      <SelectField
        size={size}
        label={copy("Protection decision")}
        value={draft.status}
        selectedDisplay={display}
        options={options}
        onChange={changeStatus}
        placeholder={copy("Protection decision")}
        emptyText={copy("Protection decision")}
        searchable={false}
        disabled={draft.pending}
        triggerTestID="git-project-policy-status"
      />
      {draft.review ? (
        <Text style={styles.muted} testID="git-project-policy-observed">
          {copy("Observed protection: {{status}}", {
            status: label(
              draft.review.page.entries.find((entry) => entry.ref === draft.review?.ref)?.status ??
                "unknown",
            ),
          })}
        </Text>
      ) : null}
      {diagnostic ? (
        <Text
          style={styles.muted}
          accessibilityLiveRegion="polite"
          testID="git-project-policy-diagnostic"
        >
          {diagnostic}
          {": "}
          {copy("Inspect local protection again before another change.")}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          size={size}
          variant="outline"
          disabled={!enabled || !connected || draft.pending}
          onPress={inspect}
          testID="git-project-policy-inspect"
        >
          {copy("Inspect local protection")}
        </Button>
        <Button
          size={size}
          disabled={!draft.review || !!problem || draft.pending}
          onPress={review}
          testID="git-project-policy-review"
        >
          {copy("Review protection change")}
        </Button>
      </View>
      {selected ? (
        <GitConfirmationSheet
          confirmation={selected.confirmation}
          visible={active && available}
          pending={draft.pending}
          enabled={enabled}
          scopeLabel={copy("Local branch protection")}
          notice={state.notice}
          onClose={close}
          execute={execute}
        />
      ) : null}
    </View>
  );
}
