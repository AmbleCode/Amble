import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { SongTracking } from "@getpaseo/protocol/song-tracking";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { botsTrackingResources } from "@/i18n/resources/bots-tracking";
import { timeLabel } from "../utility-pages/activity-model";
import {
  CONDITION_KINDS,
  INTERVAL_CHOICES,
  draftError,
  draftToInput,
  type DraftError,
  emptyTrackingDraft,
  intervalLabelKey,
  trackingStateKey,
  type ConditionKind,
  type IntervalChoice,
  type TrackingDraft,
} from "./model";
import type { TrackingsModel } from "./use-trackings";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsTrackingResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsTracking.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

export function TrackingPanel({ model, botId }: { model: TrackingsModel; botId: string }) {
  const { t } = useTranslation();
  const [formOpen, setFormOpen] = useState(false);
  const open = useCallback(() => setFormOpen(true), []);
  const close = useCallback(() => setFormOpen(false), []);
  const busy = model.pending !== null;
  const save = useCallback(
    async (draft: TrackingDraft) => {
      const input = draftToInput(botId, draft);
      if (!input) return;
      if (await model.create(input)) setFormOpen(false);
    },
    [botId, model],
  );
  return (
    <View style={styles.card} testID="bot-trackings">
      <Text style={styles.hint}>{tx(t, "hint")}</Text>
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
      {model.phase === "ready" && model.trackings.length === 0 && !formOpen && (
        <Text style={styles.hint}>{tx(t, "empty")}</Text>
      )}
      {model.phase === "ready" &&
        model.trackings.map((tracking) => (
          <TrackingCard key={tracking.id} tracking={tracking} model={model} busy={busy} />
        ))}
      {model.failure && model.failure !== "unavailable" && (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, model.failure)}
        </Text>
      )}
      {model.phase === "ready" && !formOpen && (
        <Button size="sm" variant="outline" style={styles.start} disabled={busy} onPress={open}>
          {tx(t, "add")}
        </Button>
      )}
      {model.phase === "ready" && formOpen && (
        <TrackingForm busy={busy} onSave={save} onCancel={close} />
      )}
    </View>
  );
}

function conditionSummary(t: T, tracking: SongTracking): string {
  const { condition } = tracking;
  if (condition.kind === "contains") return tx(t, "condSummary_contains", { text: condition.text });
  if (condition.kind === "price")
    return tx(t, "condSummary_price", { amount: String(condition.below) });
  return tx(t, "condSummary_change");
}

function LastResult({ tracking }: { tracking: SongTracking }) {
  const { t } = useTranslation();
  const last = tracking.lastResult;
  if (!last) return <Text style={styles.hint}>{tx(t, "never")}</Text>;
  return (
    <View style={styles.stack} testID={`tracking-${tracking.id}-last`}>
      <Text style={styles.last}>
        {tx(t, `out_${last.outcome}`)} · {tx(t, "last", { when: timeLabel(last.at) ?? "" })}
      </Text>
      {last.summary ? (
        <Text selectable style={styles.hint}>
          {tx(t, "reason", { reason: last.summary })}
        </Text>
      ) : null}
    </View>
  );
}

function SignInNotice({ id, note }: { id: string; note: "requested" | "unavailable" | null }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack} testID={`tracking-${id}-sign-in`}>
      <Text accessibilityRole="alert" style={styles.hint}>
        {tx(t, "needsSignInHint")}
      </Text>
      {note ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, note === "requested" ? "signInSent" : "signInNone")}
        </Text>
      ) : null}
    </View>
  );
}

type PillTone = "success" | "warning" | "muted";
const PILL = { success: "pillSuccess", warning: "pillWarning", muted: "pillMuted" } as const;
const DOT = { success: "dotSuccess", warning: "dotWarning", muted: "dotMuted" } as const;

/**
 * The standing state. Text is always the full-contrast foreground on the status tint, so the label
 * passes WCAG AA on every theme; the state hue rides on the border and dot, never on the text alone.
 */
function StatePill({ id, label, tone }: { id: string; label: string; tone: PillTone }) {
  const pillStyle = useMemo(() => [styles.pill, styles[PILL[tone]]], [tone]);
  const dotStyle = useMemo(() => [styles.pillDot, styles[DOT[tone]]], [tone]);
  return (
    <View style={pillStyle} testID={`tracking-${id}-state`}>
      <View style={dotStyle} />
      <Text style={styles.pillText}>{label}</Text>
    </View>
  );
}

function TrackingCard({
  tracking,
  model,
  busy,
}: {
  tracking: SongTracking;
  model: TrackingsModel;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const mine = model.pending === tracking.id;
  const stateKey = trackingStateKey(tracking);
  const intervalKey = intervalLabelKey(tracking.intervalMinutes);
  const now = useCallback(() => void model.check(tracking.id), [model, tracking.id]);
  const toggle = useCallback(
    () => void model.setStatus(tracking.id, tracking.status === "paused" ? "active" : "paused"),
    [model, tracking.id, tracking.status],
  );
  const signIn = useCallback(() => void model.requestSignIn(tracking.id), [model, tracking.id]);
  const ask = useCallback(() => setConfirming(true), []);
  const keep = useCallback(() => setConfirming(false), []);
  const remove = useCallback(() => {
    setConfirming(false);
    void model.remove(tracking.id);
  }, [model, tracking.id]);
  const signInNote = model.signIn?.id === tracking.id ? model.signIn.status : null;
  let tone: PillTone = "muted";
  if (tracking.needsSignIn) tone = "warning";
  else if (tracking.status === "active") tone = "success";
  return (
    <View style={styles.entry} testID={`tracking-${tracking.id}`}>
      <View style={styles.entryHeader}>
        <Text style={styles.subject}>{tracking.title}</Text>
        <StatePill id={tracking.id} label={tx(t, stateKey)} tone={tone} />
      </View>
      <Text style={styles.hint}>{conditionSummary(t, tracking)}</Text>
      <Text selectable style={styles.hint}>
        {tracking.url}
      </Text>
      <Text style={styles.hint}>
        {intervalKey
          ? tx(t, intervalKey)
          : tx(t, "everyMinutes", { minutes: tracking.intervalMinutes })}
        {tracking.status === "active" && tracking.nextCheckAt !== null && !tracking.needsSignIn
          ? ` · ${tx(t, "next", { when: timeLabel(tracking.nextCheckAt) ?? "" })}`
          : ""}
      </Text>
      <LastResult tracking={tracking} />
      {tracking.needsSignIn ? <SignInNotice id={tracking.id} note={signInNote} /> : null}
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
          {tracking.needsSignIn ? (
            <Button size="sm" variant="outline" disabled={busy} onPress={signIn}>
              {tx(t, "signIn")}
            </Button>
          ) : null}
          <Button size="sm" variant="outline" disabled={busy || tracking.checking} onPress={now}>
            {mine ? tx(t, "working") : tx(t, "now")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onPress={toggle}>
            {tx(t, tracking.status === "paused" ? "resume" : "pause")}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onPress={ask}>
            {tx(t, "remove")}
          </Button>
        </View>
      )}
    </View>
  );
}

/** The validation message sits directly under the field it is about, and wraps instead of truncating. */
function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text accessibilityRole="alert" style={styles.error} testID="bot-tracking-field-error">
      {message}
    </Text>
  );
}

function TrackingForm({
  busy,
  onSave,
  onCancel,
}: {
  busy: boolean;
  onSave(draft: TrackingDraft): Promise<void>;
  onCancel(): void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<TrackingDraft>(emptyTrackingDraft);
  const [touched, setTouched] = useState(false);
  const title = useCallback((value: string) => setDraft((d) => ({ ...d, title: value })), []);
  const url = useCallback((value: string) => setDraft((d) => ({ ...d, url: value })), []);
  const contains = useCallback((value: string) => setDraft((d) => ({ ...d, contains: value })), []);
  const price = useCallback((value: string) => setDraft((d) => ({ ...d, price: value })), []);
  const condition = useCallback(
    (value: ConditionKind) => setDraft((d) => ({ ...d, condition: value })),
    [],
  );
  const interval = useCallback(
    (value: IntervalChoice) => setDraft((d) => ({ ...d, intervalMinutes: value })),
    [],
  );
  const error = draftError(draft);
  const shown = touched ? error : null;
  const errorText = (key: DraftError) => (shown === key ? tx(t, key) : null);
  const save = useCallback(() => {
    setTouched(true);
    if (draftError(draft) === null) void onSave(draft);
  }, [draft, onSave]);
  const conditionOptions = useMemo<SelectFieldOption<ConditionKind>[]>(
    () => CONDITION_KINDS.map((value) => ({ id: value, value, label: tx(t, `cond_${value}`) })),
    [t],
  );
  const intervalOptions = useMemo<SelectFieldOption<IntervalChoice>[]>(
    () =>
      INTERVAL_CHOICES.map((value) => ({ id: String(value), value, label: tx(t, `int_${value}`) })),
    [t],
  );
  const conditionDisplay = useMemo(
    () => (draft.condition ? { label: tx(t, `cond_${draft.condition}`) } : null),
    [draft.condition, t],
  );
  const intervalDisplay = useMemo(
    () => (draft.intervalMinutes ? { label: tx(t, `int_${draft.intervalMinutes}`) } : null),
    [draft.intervalMinutes, t],
  );
  return (
    <View style={styles.form} testID="bot-tracking-form">
      <Field label={tx(t, "fieldTitle")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldTitle")}
          initialValue={draft.title}
          onChangeText={title}
          size="sm"
          editable={!busy}
          maxLength={160}
        />
        <FieldError message={errorText("errTitle")} />
      </Field>
      <Field
        label={tx(t, "fieldUrl")}
        hint={shown === "errUrl" ? undefined : tx(t, "fieldUrlHint")}
      >
        <FormTextInput
          accessibilityLabel={tx(t, "fieldUrl")}
          initialValue={draft.url}
          onChangeText={url}
          size="sm"
          editable={!busy}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={2100}
        />
        <FieldError message={errorText("errUrl")} />
      </Field>
      <SelectField
        label={tx(t, "fieldCondition")}
        size="sm"
        value={draft.condition}
        selectedDisplay={conditionDisplay}
        options={conditionOptions}
        onChange={condition}
        placeholder={tx(t, "condPlaceholder")}
        emptyText={tx(t, "condPlaceholder")}
        disabled={busy}
        error={errorText("errCondition")}
        testID="bot-tracking-condition"
        triggerTestID="bot-tracking-condition-button"
      />
      {draft.condition === "contains" && (
        <Field label={tx(t, "fieldContains")}>
          <FormTextInput
            accessibilityLabel={tx(t, "fieldContains")}
            initialValue={draft.contains}
            onChangeText={contains}
            size="sm"
            editable={!busy}
            maxLength={340}
          />
          <FieldError message={errorText("errContains")} />
        </Field>
      )}
      {draft.condition === "price" && (
        <Field label={tx(t, "fieldPrice")}>
          <FormTextInput
            accessibilityLabel={tx(t, "fieldPrice")}
            initialValue={draft.price}
            onChangeText={price}
            size="sm"
            editable={!busy}
            keyboardType="decimal-pad"
            maxLength={20}
          />
          <FieldError message={errorText("errPrice")} />
        </Field>
      )}
      <SelectField
        label={tx(t, "fieldInterval")}
        size="sm"
        value={draft.intervalMinutes}
        selectedDisplay={intervalDisplay}
        options={intervalOptions}
        onChange={interval}
        placeholder={tx(t, "intervalPlaceholder")}
        emptyText={tx(t, "intervalPlaceholder")}
        hint={tx(t, "intervalFloor")}
        disabled={busy}
        error={errorText("errInterval")}
        testID="bot-tracking-interval"
        triggerTestID="bot-tracking-interval-button"
      />
      <Text style={styles.hint}>{tx(t, "safety")}</Text>
      <View style={styles.row}>
        <Button size="sm" variant="default" disabled={busy} onPress={save}>
          {busy ? tx(t, "working") : tx(t, "save")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={onCancel}>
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
  last: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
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
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotSuccess: { backgroundColor: theme.colors.statusSuccess },
  dotWarning: { backgroundColor: theme.colors.statusWarning },
  dotMuted: { backgroundColor: theme.colors.foregroundMuted },
  pillText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  form: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
}));
