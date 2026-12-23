import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { AgUiProviderViewWire } from "@getpaseo/protocol/ag-ui-providers";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Switch } from "@/components/ui/switch";
import { agUiSettingsResources } from "@/i18n/resources/ag-ui-settings";
import {
  agUiDraftError,
  codeKey,
  draftFromView,
  draftToSave,
  emptyAgUiDraft,
  hostOfAddress,
  providerIdFor,
  type AgUiDraft,
  type AgUiDraftError,
  type AgUiFailure,
} from "./model";
import {
  useAgUiProviders,
  type AgUiProvidersClient,
  type AgUiProvidersModel,
} from "./use-ag-ui-providers";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = agUiSettingsResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`agUiSettings.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

type FormTarget = { mode: "add" } | { mode: "edit"; id: string };
const ADD: FormTarget = { mode: "add" };

export function AgUiProvidersPanel({ model }: { model: AgUiProvidersModel }) {
  const { t } = useTranslation();
  const [form, setForm] = useState<FormTarget | null>(null);
  const busy = model.pending !== null;
  const openAdd = useCallback(() => setForm({ mode: "add" }), []);
  const close = useCallback(() => setForm(null), []);
  const editing = form?.mode === "edit" ? form.id : null;
  return (
    <View style={styles.card} testID="ag-ui-providers">
      <Text style={styles.hint}>{tx(t, "hint")}</Text>
      <Text style={styles.hint} testID="ag-ui-no-tools-note">
        {tx(t, "noTools")}
      </Text>
      {model.phase === "loading" && <Text style={styles.hint}>{tx(t, "loading")}</Text>}
      {(model.phase === "unavailable" || model.phase === "denied") && (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, model.phase === "denied" ? "denied" : "unavailable")}
        </Text>
      )}
      {model.phase === "error" && (
        <View style={styles.stack}>
          <Text accessibilityRole="alert" style={styles.error}>
            {tx(t, "loadError")}
          </Text>
          <Button size="sm" variant="outline" style={styles.start} onPress={model.refresh}>
            {tx(t, "retry")}
          </Button>
        </View>
      )}
      {model.phase === "ready" && model.providers.length === 0 && !form && (
        <Text style={styles.hint}>{tx(t, "empty")}</Text>
      )}
      {model.phase === "ready" &&
        model.providers.map((provider) =>
          editing === provider.id ? (
            <ProviderForm
              key={`edit-${provider.id}`}
              model={model}
              target={form!}
              original={provider}
              onDone={close}
            />
          ) : (
            <ProviderCard
              key={provider.id}
              provider={provider}
              model={model}
              busy={busy}
              onEdit={setForm}
            />
          ),
        )}
      <FailureNote failure={model.failure} />
      {model.phase === "ready" && !form && (
        <Button size="sm" variant="outline" style={styles.start} disabled={busy} onPress={openAdd}>
          {tx(t, "add")}
        </Button>
      )}
      {model.phase === "ready" && form?.mode === "add" && (
        <ProviderForm key="add" model={model} target={form} onDone={close} />
      )}
    </View>
  );
}

/**
 * The add form alone, with an address already filled in, for a link that names an agent. Saving
 * still needs the same confirmations, and nothing is sent to the address before it.
 */
export function AgUiAgentConnect({
  client,
  address,
  onSaved,
  onCancel,
}: {
  client: AgUiProvidersClient;
  address: string;
  onSaved(id: string, name: string): void;
  onCancel(): void;
}) {
  const model = useAgUiProviders(client);
  const { t } = useTranslation();
  if (model.phase !== "ready")
    return (
      <Text style={styles.hint}>{tx(t, model.phase === "loading" ? "loading" : "loadError")}</Text>
    );
  return (
    <View style={styles.stack}>
      <FailureNote failure={model.failure} />
      <ProviderForm
        model={model}
        target={ADD}
        initialUrl={address}
        onSaved={onSaved}
        onDone={onCancel}
      />
    </View>
  );
}

function FailureNote({ failure }: { failure: AgUiFailure | null }) {
  const { t } = useTranslation();
  if (!failure || failure.kind === "unavailable") return null;
  const key = failure.kind === "denied" ? "denied" : codeKey(failure.code);
  return (
    <Text accessibilityRole="alert" style={styles.error} testID="ag-ui-failure">
      {tx(t, key)}
    </Text>
  );
}

type PillTone = "success" | "warning" | "muted";
const PILL = { success: "pillSuccess", warning: "pillWarning", muted: "pillMuted" } as const;
const DOT = { success: "dotSuccess", warning: "dotWarning", muted: "dotMuted" } as const;

function StatePill({ id, label, tone }: { id: string; label: string; tone: PillTone }) {
  const pillStyle = useMemo(() => [styles.pill, styles[PILL[tone]]], [tone]);
  const dotStyle = useMemo(() => [styles.pillDot, styles[DOT[tone]]], [tone]);
  return (
    <View style={pillStyle} testID={`ag-ui-${id}-state`}>
      <View style={dotStyle} />
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
}

function ProviderCard({
  provider,
  model,
  busy,
  onEdit,
}: {
  provider: AgUiProviderViewWire;
  model: AgUiProvidersModel;
  busy: boolean;
  onEdit(target: FormTarget): void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const mine = model.pending === provider.id;
  const test = useCallback(() => void model.test(provider.id), [model, provider.id]);
  const edit = useCallback(() => onEdit({ mode: "edit", id: provider.id }), [onEdit, provider.id]);
  const clearKey = useCallback(() => void model.clearKey(provider.id), [model, provider.id]);
  const ask = useCallback(() => setConfirming(true), []);
  const keep = useCallback(() => setConfirming(false), []);
  const remove = useCallback(() => {
    setConfirming(false);
    void model.remove(provider.id);
  }, [model, provider.id]);
  const testedHere = model.tested?.id === provider.id ? model.tested.outcome : null;
  let tone: PillTone = "muted";
  if (provider.availability === "available") tone = "success";
  else if (provider.availability === "unavailable") tone = "warning";
  return (
    <View style={styles.entry} testID={`ag-ui-${provider.id}`}>
      <View style={styles.entryHeader}>
        <Text style={styles.subject}>{provider.label}</Text>
        <StatePill id={provider.id} label={tx(t, `state_${provider.availability}`)} tone={tone} />
      </View>
      <Text selectable style={styles.hint}>
        {provider.host || tx(t, "noHost")}
        {provider.frameworkLabel ? ` · ${provider.frameworkLabel}` : ""}
      </Text>
      <Text style={styles.hint}>
        {tx(t, provider.hasCredential ? "keySaved" : "noKey")}
        {provider.header ? ` · ${tx(t, "sentIn", { header: provider.header })}` : ""}
      </Text>
      {provider.privateNetworkConfirmed ? (
        <Text style={styles.hint}>{tx(t, "privateConfirmed")}</Text>
      ) : null}
      {provider.availability === "unavailable" ? (
        <Text style={styles.hint} testID={`ag-ui-${provider.id}-code`}>
          {tx(t, codeKey(provider.code))}
        </Text>
      ) : null}
      {testedHere === "ok" ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, "testedOk")}
        </Text>
      ) : null}
      <Text style={styles.hint}>{tx(t, "disclosure", { host: provider.host })}</Text>
      {confirming ? (
        <View style={styles.row}>
          <Text style={styles.hint}>{tx(t, "removeAsk")}</Text>
          <Button size="sm" variant="destructive" disabled={busy} onPress={remove}>
            {tx(t, "removeYes")}
          </Button>
          <Button size="sm" variant="ghost" onPress={keep}>
            {tx(t, "keep")}
          </Button>
        </View>
      ) : (
        <View style={styles.row}>
          <Button size="sm" variant="outline" disabled={busy} onPress={test}>
            {mine ? tx(t, "working") : tx(t, "test")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onPress={edit}>
            {tx(t, "edit")}
          </Button>
          {provider.hasCredential ? (
            <Button size="sm" variant="ghost" disabled={busy} onPress={clearKey}>
              {tx(t, "removeKey")}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy} onPress={ask}>
            {tx(t, "remove")}
          </Button>
        </View>
      )}
    </View>
  );
}

function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error} testID="ag-ui-field-error">
      {message}
    </Text>
  );
}

function ConfirmRow({
  value,
  onChange,
  label,
  hint,
  testID,
}: {
  value: boolean;
  onChange(value: boolean): void;
  label: string;
  hint?: string;
  testID: string;
}) {
  return (
    <View style={styles.confirm}>
      <View style={styles.confirmRow}>
        <Switch value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
        <Text style={styles.confirmText}>{label}</Text>
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

type TextField = "name" | "url" | "framework" | "header" | "key";
function useField(setDraft: Dispatch<SetStateAction<AgUiDraft>>, field: TextField) {
  return useCallback(
    (value: string) => setDraft((d) => ({ ...d, [field]: value })),
    [setDraft, field],
  );
}

function ProviderForm({
  model,
  target,
  original,
  initialUrl,
  onSaved,
  onDone,
}: {
  model: AgUiProvidersModel;
  target: FormTarget;
  original?: AgUiProviderViewWire;
  initialUrl?: string;
  onSaved?(id: string, name: string): void;
  onDone(): void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<AgUiDraft>(() =>
    original ? draftFromView(original) : { ...emptyAgUiDraft, url: initialUrl ?? "" },
  );
  const [touched, setTouched] = useState(false);
  // After a save whose key failed, the endpoint exists: the next Save edits it, not adds another.
  const [savedId, setSavedId] = useState<string | null>(null);
  const busy = model.pending !== null;
  const editing = target.mode === "edit" || savedId !== null;
  const name = useField(setDraft, "name");
  const url = useField(setDraft, "url");
  const framework = useField(setDraft, "framework");
  const header = useField(setDraft, "header");
  const key = useField(setDraft, "key");
  const disclosure = useCallback(
    (value: boolean) => setDraft((d) => ({ ...d, disclosure: value })),
    [],
  );
  const privateNetwork = useCallback(
    (value: boolean) => setDraft((d) => ({ ...d, privateNetwork: value })),
    [],
  );
  const error = agUiDraftError(draft, editing);
  const shown: AgUiDraftError | null = touched ? error : null;
  const errorText = (code: AgUiDraftError) => (shown === code ? tx(t, code) : null);
  const host = hostOfAddress(draft.url) || original?.host || tx(t, "thisAddress");
  const submit = useCallback(async () => {
    setTouched(true);
    if (agUiDraftError(draft, editing) !== null) return;
    const id =
      (target.mode === "edit" ? target.id : savedId) ??
      providerIdFor(
        draft.name,
        model.providers.map((p) => p.id),
      );
    const result = await model.save(draftToSave(draft, id, original), draft.key);
    if (!result) return;
    if (!result.complete) setSavedId(id);
    else if (onSaved) onSaved(id, draft.name.trim());
    else onDone();
  }, [draft, editing, model, onDone, onSaved, original, savedId, target]);
  const save = useCallback(() => void submit(), [submit]);
  let urlHint: string | undefined;
  if (shown !== "errUrl") {
    urlHint =
      editing && original
        ? tx(t, "fieldUrlHintEdit", { host: original.host })
        : tx(t, "fieldUrlHint");
  }
  return (
    <View style={styles.form} testID="ag-ui-form">
      <Field label={tx(t, "fieldName")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldName")}
          initialValue={draft.name}
          onChangeText={name}
          size="sm"
          editable={!busy}
          maxLength={80}
        />
        <FieldError message={errorText("errName")} />
      </Field>
      <Field label={tx(t, "fieldUrl")} hint={urlHint}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldUrl")}
          initialValue={draft.url}
          onChangeText={url}
          size="sm"
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={2048}
          placeholder="https://"
        />
        <FieldError message={errorText("errUrl")} />
      </Field>
      <Field label={tx(t, "fieldFramework")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldFramework")}
          initialValue={draft.framework}
          onChangeText={framework}
          size="sm"
          editable={!busy}
          maxLength={40}
        />
      </Field>
      <Field label={tx(t, "fieldKey")} hint={tx(t, editing ? "fieldKeyHintEdit" : "fieldKeyHint")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldKey")}
          initialValue=""
          onChangeText={key}
          size="sm"
          editable={!busy}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={8192}
        />
        <FieldError message={errorText("errKey")} />
      </Field>
      <Field label={tx(t, "fieldHeader")} hint={tx(t, "fieldHeaderHint")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldHeader")}
          initialValue={draft.header}
          onChangeText={header}
          size="sm"
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={64}
          placeholder="Authorization"
        />
        <FieldError message={errorText("errHeader")} />
      </Field>
      <ConfirmRow
        value={draft.disclosure}
        onChange={disclosure}
        label={tx(t, "confirmDisclosure")}
        hint={tx(t, "disclosure", { host })}
        testID="ag-ui-confirm-disclosure"
      />
      <FieldError message={errorText("errDisclosure")} />
      <ConfirmRow
        value={draft.privateNetwork}
        onChange={privateNetwork}
        label={tx(t, "confirmPrivate")}
        hint={tx(t, "privateHint")}
        testID="ag-ui-confirm-private"
      />
      <View style={styles.row}>
        <Button size="sm" variant="default" disabled={busy} onPress={save}>
          {busy ? tx(t, "working") : tx(t, "save")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={onDone}>
          {tx(t, "cancel")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  stack: { gap: theme.spacing[2] },
  start: { alignSelf: "flex-start" },
  entry: {
    gap: theme.spacing[1],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  entryHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  subject: { flex: 1, minWidth: 0, color: theme.colors.foreground, fontSize: theme.fontSize.base },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    flexShrink: 0,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: 2,
  },
  pillSuccess: {
    backgroundColor: theme.colors.statusSuccessTint,
    borderColor: theme.colors.statusSuccess,
  },
  pillWarning: {
    backgroundColor: theme.colors.statusWarningTint,
    borderColor: theme.colors.statusWarning,
  },
  pillMuted: { backgroundColor: theme.colors.surface3, borderColor: theme.colors.border },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  dotSuccess: { backgroundColor: theme.colors.statusSuccess },
  dotWarning: { backgroundColor: theme.colors.statusWarning },
  dotMuted: { backgroundColor: theme.colors.foregroundMuted },
  pillText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  confirm: { gap: theme.spacing[1] },
  confirmRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  confirmText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  form: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
}));
