import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { ConversationExportInput } from "./file-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  canSubmitConversationHandoff,
  conversationHandoffPrompt,
  openConversationHandoff,
  type ConversationHandoffClient,
  type ConversationHandoffModel,
  type HandoffModelInputs,
  type HandoffState,
} from "./model";
import {
  CONVERSATION_CONTEXT_MAX_CHARS,
  type ConversationParseResult,
  type ConversationSource,
} from "./parse";

export interface ConversationHandoffFormProps extends HandoffModelInputs {
  visible: boolean;
  scopeKey: string;
  onCreated: (agent: Awaited<ReturnType<ConversationHandoffClient["createAgent"]>>) => void;
}
type FieldSize = "sm" | "md";
interface EditorProps {
  model: ConversationHandoffModel;
  state: HandoffState;
  size: FieldSize;
}

/** Fresh per sheet/host/project; source disclosure retains drafts and editing surfaces. */
export function ConversationHandoffForm(props: ConversationHandoffFormProps) {
  if (!props.visible) return null;
  return <OpenConversationHandoff key={props.scopeKey} {...props} />;
}

function OpenConversationHandoff({
  client,
  active,
  providers,
  targets,
  catalogStatus,
  createKey,
  onCreated,
}: ConversationHandoffFormProps) {
  const compact = useIsCompactFormFactor();
  const size = compact ? "md" : "sm";
  const inputs = useMemo(
    () => ({ client, active, providers, targets, catalogStatus, createKey }),
    [client, active, providers, targets, catalogStatus, createKey],
  );
  const [model] = useState(() => openConversationHandoff(inputs));
  useEffect(() => {
    model.activate();
    return () => model.close();
  }, [model]);
  useEffect(() => model.applyInputs(inputs), [model, inputs]);
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const containerStyle = useMemo(() => [styles.container, !active && styles.hidden], [active]);
  const submit = useCallback(async () => {
    const agent = await model.submit();
    if (agent) onCreated(agent);
  }, [model, onCreated]);
  return (
    <View style={containerStyle} testID="conversation-handoff">
      <ConversationInput model={model} state={state} size={size} />
      {state.parsed?.status === "ready" ? (
        <>
          <ReviewedContext model={model} state={state} size={size} parsed={state.parsed} />
          <HandoffDestination
            model={model}
            state={state}
            size={size}
            providers={providers}
            targets={targets}
          />
          <HandoffTextField
            labelKey="nextRequest"
            initialValue={state.request}
            onChange={model.setRequest}
            pending={state.pending || state.filePending}
            size={size}
            testID="conversation-handoff-request"
            placeholderKey="requestPlaceholder"
          />
          <HandoffSubmission state={state} size={size} inputs={inputs} onSubmit={submit} />
        </>
      ) : null}
      <HandoffFailure failure={state.failure} />
    </View>
  );
}

function ConversationInput({ model, state, size }: EditorProps) {
  const { t } = useTranslation();
  const options = useMemo(
    () =>
      (["chatgpt", "claude", "grok", "other"] as ConversationSource[]).map((value) => ({
        id: value,
        value,
        label: t(`importSession.handoff.sources.${value}`),
      })),
    [t],
  );
  const display = useMemo(
    () => ({ label: t(`importSession.handoff.sources.${state.source}`) }),
    [state.source, t],
  );
  const parseError =
    state.parsed?.status === "invalid"
      ? t(`importSession.handoff.errors.${state.parsed.code}`)
      : null;
  return (
    <>
      <Text style={styles.hint}>{t("importSession.handoff.hint")}</Text>
      <ConversationExportInput model={model} state={state} size={size} />
      <SelectField
        label={t("importSession.handoff.source")}
        value={state.source}
        selectedDisplay={display}
        options={options}
        onChange={model.setSource}
        placeholder={t("importSession.handoff.source")}
        emptyText={t("importSession.handoff.source")}
        disabled={state.pending || state.filePending}
        size={size}
        testID="conversation-handoff-source"
      />
      <HandoffTextField
        labelKey="input"
        initialValue={state.input}
        resetKey={state.inputRevision}
        onChange={model.setInput}
        pending={state.pending || state.filePending}
        size={size}
        testID="conversation-handoff-input"
        placeholderKey="inputPlaceholder"
      />
      <Button
        variant="secondary"
        size={size}
        onPress={model.review}
        disabled={state.pending || state.filePending || !state.input.trim()}
        testID="conversation-handoff-review"
      >
        {t("importSession.handoff.review")}
      </Button>
      {parseError ? (
        <Text
          style={styles.error}
          accessibilityRole="alert"
          testID="conversation-handoff-parse-error"
        >
          {parseError}
        </Text>
      ) : null}
    </>
  );
}

function ReviewedContext({
  model,
  state,
  size,
  parsed,
}: EditorProps & { parsed: Extract<ConversationParseResult, { status: "ready" }> }) {
  const { t } = useTranslation();
  const selected = parsed.conversations.find((row) => row.id === state.conversationId);
  const display = useMemo(() => (selected ? { label: selected.title } : null), [selected]);
  const options = useMemo(
    () => parsed.conversations.map((row) => ({ id: row.id, value: row.id, label: row.title })),
    [parsed.conversations],
  );
  return (
    <>
      {parsed.omittedConversations > 0 ? (
        <Text style={styles.hint}>
          {t("importSession.handoff.omittedConversations", { count: parsed.omittedConversations })}
        </Text>
      ) : null}
      {parsed.conversations.length > 1 ? (
        <SelectField
          label={t("importSession.handoff.conversation")}
          value={state.conversationId}
          selectedDisplay={display}
          options={options}
          onChange={model.chooseConversation}
          placeholder={t("importSession.handoff.conversation")}
          emptyText={t("importSession.handoff.conversation")}
          searchable
          searchPlaceholder={t("importSession.handoff.searchConversations")}
          disabled={state.pending || state.filePending}
          size={size}
          testID="conversation-handoff-conversation"
        />
      ) : null}
      <Text style={styles.hint} testID="conversation-handoff-source-summary">
        {t("importSession.handoff.contextSource", {
          source: t(`importSession.handoff.sources.${selected?.source ?? state.source}`),
        })}
      </Text>
      <Text style={styles.hint}>{t("importSession.handoff.textOnly")}</Text>
      {state.truncated ? (
        <Text style={styles.hint} accessibilityRole="alert" testID="conversation-handoff-truncated">
          {t("importSession.handoff.truncated", { limit: CONVERSATION_CONTEXT_MAX_CHARS })}
        </Text>
      ) : null}
      <HandoffTextField
        labelKey="context"
        initialValue={state.context}
        resetKey={state.contextRevision}
        onChange={model.setContext}
        pending={state.pending || state.filePending}
        size={size}
        testID="conversation-handoff-context"
      />
    </>
  );
}

function HandoffDestination({
  model,
  state,
  size,
  providers,
  targets,
}: EditorProps & Pick<HandoffModelInputs, "providers" | "targets">) {
  const { t } = useTranslation();
  const targetDisplay = useMemo(
    () => (state.target ? { label: state.target.label } : null),
    [state.target],
  );
  const providerDisplay = useMemo(
    () => (state.provider ? { label: state.provider.label } : null),
    [state.provider],
  );
  const projectOptions = useMemo(
    () => targets.map((target) => ({ id: target.cwd, value: target.cwd, label: target.label })),
    [targets],
  );
  const providerOptions = useMemo(
    () =>
      providers.map((provider) => ({
        id: provider.provider,
        value: provider.provider,
        label: provider.label,
      })),
    [providers],
  );
  return (
    <>
      <SelectField
        label={t("importSession.handoff.project")}
        value={state.target?.cwd ?? null}
        selectedDisplay={targetDisplay}
        options={projectOptions}
        onChange={model.setTarget}
        placeholder={t("importSession.handoff.chooseProject")}
        emptyText={t("importSession.handoff.noProjects")}
        disabled={state.pending || state.filePending}
        size={size}
        testID="conversation-handoff-project"
      />
      <SelectField
        label={t("importSession.handoff.provider")}
        value={state.provider?.provider ?? null}
        selectedDisplay={providerDisplay}
        options={providerOptions}
        onChange={model.setProvider}
        placeholder={t("importSession.handoff.chooseProvider")}
        emptyText={t("importSession.handoff.noProviders")}
        disabled={state.pending || state.filePending}
        size={size}
        testID="conversation-handoff-provider"
      />
    </>
  );
}

function HandoffTextField({
  labelKey,
  initialValue,
  resetKey,
  onChange,
  pending,
  size,
  testID,
  placeholderKey,
}: {
  labelKey: "input" | "context" | "nextRequest";
  initialValue: string;
  resetKey?: number;
  onChange: (text: string) => void;
  pending: boolean;
  size: FieldSize;
  testID: string;
  placeholderKey?: "inputPlaceholder" | "requestPlaceholder";
}) {
  const { t } = useTranslation();
  const label = t(`importSession.handoff.${labelKey}`);
  return (
    <Field label={label}>
      <FormTextInput
        size={size}
        initialValue={initialValue}
        resetKey={resetKey}
        multiline
        editable={!pending}
        accessibilityLabel={label}
        placeholder={placeholderKey ? t(`importSession.handoff.${placeholderKey}`) : undefined}
        onChangeText={onChange}
        style={labelKey === "context" ? styles.context : styles.input}
        testID={testID}
      />
    </Field>
  );
}

function HandoffSubmission({
  state,
  size,
  inputs,
  onSubmit,
}: Omit<EditorProps, "model"> & {
  inputs: HandoffModelInputs;
  onSubmit: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const [showPrompt, setShowPrompt] = useState(false);
  const togglePrompt = useCallback(() => setShowPrompt((current) => !current), []);
  const accessibilityState = useMemo(() => ({ expanded: showPrompt }), [showPrompt]);
  return (
    <>
      <HandoffReadiness state={state} inputs={inputs} />
      <Text style={styles.hint}>{t("importSession.handoff.newSession")}</Text>
      <Button
        variant="ghost"
        size={size}
        onPress={togglePrompt}
        accessibilityState={accessibilityState}
        testID="conversation-handoff-preview-toggle"
      >
        {t(showPrompt ? "importSession.handoff.hideMessage" : "importSession.handoff.showMessage")}
      </Button>
      {showPrompt ? (
        <Text selectable style={styles.preview} testID="conversation-handoff-message-preview">
          {conversationHandoffPrompt(state)}
        </Text>
      ) : null}
      <Button
        size={size}
        onPress={onSubmit}
        disabled={!canSubmitConversationHandoff(state, inputs)}
        loading={state.pending}
        testID="conversation-handoff-submit"
      >
        {t(state.pending ? "importSession.handoff.creating" : "importSession.handoff.continue")}
      </Button>
    </>
  );
}

function HandoffReadiness({ state, inputs }: { state: HandoffState; inputs: HandoffModelInputs }) {
  const { t } = useTranslation();
  const hints = handoffReadinessHints(state, inputs);
  return (
    <>
      {hints.map((key) => (
        <Text key={key} style={styles.hint}>
          {t(key)}
        </Text>
      ))}
    </>
  );
}
function handoffReadinessHints(state: HandoffState, inputs: HandoffModelInputs) {
  const hints: string[] = [];
  if (!inputs.client) hints.push("importSession.status.connectHost");
  if (inputs.catalogStatus === "loading") hints.push("importSession.handoff.loadingProviders");
  if (inputs.catalogStatus === "unsupported") hints.push("importSession.status.updateHost");
  if ((inputs.catalogStatus ?? "ready") === "ready") {
    if (inputs.providers.length === 0) hints.push("importSession.handoff.noProviders");
    else if (!inputs.providers.some((row) => row.provider === state.provider?.provider))
      hints.push("importSession.handoff.providerUnavailable");
  }
  if (inputs.targets.length === 0) hints.push("importSession.handoff.noProjects");
  else if (
    !inputs.targets.some(
      (row) => row.cwd === state.target?.cwd && row.workspaceId === state.target?.workspaceId,
    )
  )
    hints.push(
      state.target
        ? "importSession.handoff.projectUnavailable"
        : "importSession.handoff.chooseProject",
    );
  if (!state.context.trim()) hints.push("importSession.handoff.contextRequired");
  if (!state.request.trim()) hints.push("importSession.handoff.requestRequired");
  return hints;
}
function HandoffFailure({ failure }: { failure: HandoffState["failure"] }) {
  const { t } = useTranslation();
  if (!failure) return null;
  return (
    <Text style={styles.error} accessibilityRole="alert" testID="conversation-handoff-failure">
      {t(`importSession.handoff.errors.${failure}`)}
    </Text>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[3] },
  hidden: { display: "none" },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  error: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  input: { minHeight: 88, maxHeight: 160 },
  context: { minHeight: 160, maxHeight: 280 },
  preview: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
