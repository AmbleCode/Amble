import { stashRecoveryRequiresInspection } from "./stash-read-model";
import { useGitToolsCopy } from "./use-copy";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { Text, View } from "react-native";
import type {
  GitReplayState,
  GitToolsOperation,
  GitToolsStashRecovery,
} from "@getpaseo/protocol/git-tools";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  openGitOperationForm,
  OPERATION_FORMS,
  type GitOperationKind,
  type OperationField,
  type OperationFormState,
} from "./operation-model";
import { gitToolsStyles as styles } from "./styles";
import type { GitToolsGuard } from "./model";

export interface GitOperationRequest {
  kind: GitOperationKind;
  seed?: Record<string, string>;
  snapshot: GitToolsGuard;
  changedCount: number;
  parentCount?: number;
}
export interface GitConfirmation {
  operation: GitToolsOperation;
  title: string;
  message: string;
  acknowledgement?: string;
  snapshot: GitToolsGuard;
  receiveReplay?: (state: GitReplayState) => void;
  receiveStashRecovery?: (result: GitToolsStashRecovery) => void;
  eligibility?: {
    expiresAtMs: number;
    check: () => string | null;
    subscribe: (listener: () => void) => () => void;
  };
}
type Execute = (
  operation: GitToolsOperation,
  snapshot: GitToolsGuard,
  quiet?: boolean,
  receiveReplay?: (state: GitReplayState) => void,
  receiveStashRecovery?: (result: GitToolsStashRecovery) => void,
) => Promise<boolean>;
function needsAcknowledgement(state: OperationFormState) {
  return (
    (state.kind === "reset" && state.values.mode === "hard") ||
    (state.kind === "branchDelete" && state.force)
  );
}

function OperationInput({
  field,
  value,
  onChange,
  disabled,
  size,
  registerEditor,
}: {
  field: OperationField;
  value: string;
  onChange: (key: string, value: string) => void;
  disabled: boolean;
  size: "sm" | "md";
  registerEditor: (key: string, editor: EditingTextInputHandle | null) => void;
}) {
  const copy = useGitToolsCopy();
  const change = useCallback((next: string) => onChange(field.key, next), [onChange, field.key]);
  const setEditor = useCallback(
    (editor: EditingTextInputHandle | null) => registerEditor(field.key, editor),
    [registerEditor, field.key],
  );
  const options = useMemo(
    () => field.options?.map((item) => ({ value: item, label: copy(item), disabled })),
    [field.options, copy, disabled],
  );
  return (
    <Field label={`${copy(field.label)}${field.optional ? copy(" (optional)") : ""}`}>
      {options ? (
        <SegmentedControl size={size} value={value} options={options} onValueChange={change} />
      ) : (
        <FormTextInput
          ref={setEditor}
          initialValue={value}
          onChangeText={change}
          size={size}
          multiline={field.multiline}
          editable={!disabled}
          accessibilityLabel={copy(field.label)}
          testID={`git-tools-operation-field-${field.key}`}
        />
      )}
    </Field>
  );
}

export function GitOperationSheet({
  request,
  visible,
  pending,
  enabled,
  notice,
  scopeLabel,
  onClose,
  execute,
}: {
  request: GitOperationRequest;
  visible: boolean;
  pending: boolean;
  enabled: boolean;
  notice: string | null;
  scopeLabel: string;
  onClose: () => void;
  execute: Execute;
}) {
  const dismiss = useCallback(() => {
    if (!pending) onClose();
  }, [pending, onClose]);

  const copy = useGitToolsCopy();
  const [form] = useState(() =>
    openGitOperationForm(request.kind, request.seed, request.parentCount),
  );
  useEffect(() => () => form.close(), [form]);
  const state = useSyncExternalStore(form.subscribe, form.getState, form.getState);
  const editors = useRef(new Map<string, EditingTextInputHandle>());
  const registerEditor = useCallback((key: string, editor: EditingTextInputHandle | null) => {
    if (editor) editors.current.set(key, editor);
    else editors.current.delete(key);
  }, []);
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const definition = OPERATION_FORMS[request.kind]!;
  const fields = useMemo(
    () => definition.fields.filter((field) => field.key !== "mainline" || state.parentCount !== 1),
    [definition.fields, state.parentCount],
  );
  const [acknowledged, setAcknowledged] = useState(false);
  const hard = state.kind === "reset" && state.values.mode === "hard";
  const force = state.kind === "branchDelete" && state.force;
  const destructive = ["reset", "branchDelete", "tagDelete", "remoteRemove"].includes(state.kind);
  const submit = useCallback(async () => {
    for (const [key, editor] of editors.current) form.setField(key, editor.getText());
    const exact = form.getState();
    if (!exact.operation || !enabled || pending || (needsAcknowledgement(exact) && !acknowledged))
      return;
    if (await execute(exact.operation, request.snapshot)) onClose();
  }, [enabled, pending, acknowledged, execute, request.snapshot, onClose, form]);
  const includeUntracked = useCallback(
    (value: boolean) => form.setFlag("includeUntracked", value),
    [form],
  );
  const setForce = useCallback((value: boolean) => form.setFlag("force", value), [form]);
  const prune = useCallback((value: boolean) => form.setFlag("prune", value), [form]);
  const footer = useMemo(
    () => (
      <View style={styles.footer}>
        {state.error ? (
          <Text style={styles.muted} accessibilityRole="alert">
            {copy(state.error)}
          </Text>
        ) : null}
        {!enabled ? (
          <Text style={styles.muted}>
            {copy("Connect and refresh the repository before continuing.")}
          </Text>
        ) : null}
        {notice ? (
          <Text style={styles.muted} accessibilityLiveRegion="polite">
            {copy(notice)}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button variant="ghost" size={size} onPress={onClose} disabled={pending}>
            {copy("Cancel")}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            size={size}
            onPress={submit}
            disabled={!state.operation || !enabled || pending || ((hard || force) && !acknowledged)}
            loading={pending}
            testID="git-tools-operation-submit"
          >
            {hard
              ? copy("Discard {{count}} changed files and reset", {
                  count: request.changedCount,
                })
              : copy(definition.action)}
          </Button>
        </View>
      </View>
    ),
    [
      copy,
      state.error,
      state.operation,
      enabled,
      pending,
      notice,
      size,
      onClose,
      destructive,
      submit,
      hard,
      force,
      acknowledged,
      request.changedCount,
      definition.action,
    ],
  );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={dismiss}
      header={useMemo(
        () => ({
          title: copy(definition.title),
          subtitle: <Text style={styles.muted}>{scopeLabel}</Text>,
        }),
        [copy, definition.title, scopeLabel],
      )}
      footer={footer}
      testID="git-tools-operation-sheet"
    >
      <View style={styles.stack}>
        {definition.caution ? (
          <View style={styles.warning}>
            <Text style={styles.text}>{copy(definition.caution)}</Text>
          </View>
        ) : null}
        {["merge", "rebase", "cherryPick", "revert", "reset"].includes(state.kind) &&
        request.changedCount ? (
          <Text style={styles.muted}>
            {copy("You have {{count}} uncommitted changes.", { count: request.changedCount })}
          </Text>
        ) : null}
        {fields.map((field) => (
          <OperationInput
            key={field.key}
            field={field}
            value={state.values[field.key] ?? ""}
            onChange={form.setField}
            registerEditor={registerEditor}
            disabled={pending}
            size={size}
          />
        ))}
        {state.kind === "stashCreate" ? (
          <Field label={copy("Include untracked files")}>
            <Switch
              value={state.includeUntracked}
              onValueChange={includeUntracked}
              disabled={pending}
              accessibilityLabel={copy("Include untracked files")}
            />
          </Field>
        ) : null}
        {state.kind === "branchDelete" ? (
          <Field label={copy("Force delete unmerged branch")}>
            <Switch
              value={state.force}
              onValueChange={setForce}
              disabled={pending}
              accessibilityLabel={copy("Force delete unmerged branch")}
            />
          </Field>
        ) : null}
        {state.kind === "fetch" ? (
          <Field label={copy("Prune stale remote branches")}>
            <Switch
              value={state.prune}
              onValueChange={prune}
              disabled={pending}
              accessibilityLabel={copy("Prune stale remote branches")}
            />
          </Field>
        ) : null}
        {hard || force ? (
          <Field
            label={
              hard
                ? "I understand tracked edits will be overwritten and cannot be recovered from the reflog"
                : "I understand unmerged commits may become unreachable"
            }
          >
            <Switch
              value={acknowledged}
              onValueChange={setAcknowledged}
              accessibilityLabel={copy("Acknowledge destructive operation")}
              disabled={pending}
              testID="git-tools-operation-acknowledge"
            />
          </Field>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}

const noEligibilityError = () => null;
const noEligibilitySubscription = () => () => {};
function useConfirmationEligibility(confirmation: GitConfirmation, visible: boolean) {
  const [, wake] = useState(0);
  const eligibility = confirmation.eligibility;
  useEffect(() => {
    if (!visible || !eligibility) return;
    const remaining = eligibility.expiresAtMs - Date.now();
    if (remaining <= 0) return;
    const timer = setTimeout(
      () => wake((revision) => revision + 1),
      Math.min(remaining + 1, 2147483647),
    );
    return () => clearTimeout(timer);
  }, [eligibility, visible]);
  return useSyncExternalStore(
    eligibility?.subscribe ?? noEligibilitySubscription,
    eligibility?.check ?? noEligibilityError,
    eligibility?.check ?? noEligibilityError,
  );
}

function executeGitConfirmation(execute: Execute, confirmation: GitConfirmation) {
  if (confirmation.receiveStashRecovery)
    return execute(
      confirmation.operation,
      confirmation.snapshot,
      false,
      confirmation.receiveReplay,
      confirmation.receiveStashRecovery,
    );
  if (confirmation.receiveReplay)
    return execute(
      confirmation.operation,
      confirmation.snapshot,
      false,
      confirmation.receiveReplay,
    );
  return execute(confirmation.operation, confirmation.snapshot);
}

export function GitConfirmationSheet({
  confirmation,
  visible,
  pending,
  enabled,
  scopeLabel,
  notice,
  onClose,
  execute,
}: {
  confirmation: GitConfirmation;
  visible: boolean;
  pending: boolean;
  enabled: boolean;
  scopeLabel: string;
  notice: string | null;
  onClose: () => void;
  execute: Execute;
}) {
  const dismiss = useCallback(() => {
    if (!pending) onClose();
  }, [pending, onClose]);

  const copy = useGitToolsCopy();
  const eligibilityError = useConfirmationEligibility(confirmation, visible);
  const [acknowledged, setAcknowledged] = useState(false);
  const [submitted, setSubmitted] = useState<GitConfirmation | null>(null);
  const inspectionRequired =
    submitted === confirmation &&
    stashRecoveryRequiresInspection(confirmation.operation.kind, notice);
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const submit = useCallback(async () => {
    if (
      !enabled ||
      pending ||
      inspectionRequired ||
      confirmation.eligibility?.check() ||
      (confirmation.acknowledgement && !acknowledged)
    )
      return;
    setSubmitted(confirmation);
    const completed = await executeGitConfirmation(execute, confirmation);
    if (completed) onClose();
  }, [enabled, pending, inspectionRequired, confirmation, acknowledged, execute, onClose]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={dismiss}
      header={useMemo(
        () => ({
          title: copy(confirmation.title),
          subtitle: <Text style={styles.muted}>{scopeLabel}</Text>,
        }),
        [copy, confirmation.title, scopeLabel],
      )}
      testID="git-tools-confirm-sheet"
      footer={useMemo(
        () => (
          <View style={styles.footer}>
            {notice ? (
              <Text style={styles.muted} accessibilityLiveRegion="polite">
                {copy(notice)}
              </Text>
            ) : null}
            {eligibilityError ? (
              <Text
                style={styles.muted}
                accessibilityLiveRegion="polite"
                testID="git-tools-confirm-ineligible"
              >
                {copy(eligibilityError)}
              </Text>
            ) : null}
            {!enabled ? (
              <Text style={styles.muted}>
                {copy("Connect and refresh the repository before continuing.")}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button variant="ghost" onPress={onClose} size={size} disabled={pending}>
                {copy("Cancel")}
              </Button>
              <Button
                variant="destructive"
                onPress={submit}
                size={size}
                loading={pending}
                disabled={
                  !enabled ||
                  pending ||
                  inspectionRequired ||
                  !!eligibilityError ||
                  (!!confirmation.acknowledgement && !acknowledged)
                }
                testID="git-tools-confirm-submit"
              >
                {confirmation.title}
              </Button>
            </View>
          </View>
        ),
        [
          copy,
          notice,
          enabled,
          onClose,
          size,
          pending,
          inspectionRequired,
          eligibilityError,
          submit,
          confirmation.title,
          confirmation.acknowledgement,
          acknowledged,
        ],
      )}
    >
      <View style={styles.stack}>
        <Text style={styles.text}>{confirmation.message}</Text>
        {confirmation.acknowledgement ? (
          <Field label={confirmation.acknowledgement}>
            <Switch
              value={acknowledged}
              onValueChange={setAcknowledged}
              disabled={pending}
              accessibilityLabel={confirmation.acknowledgement}
              testID="git-tools-confirm-acknowledge"
            />
          </Field>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}
