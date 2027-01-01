import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { EventTriggerViewWire } from "@getpaseo/protocol/event-triggers";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { eventTriggersResources } from "@/i18n/resources/event-triggers";
import {
  EXPIRY_CHOICES,
  MODE_CHOICES,
  SOURCE_CHOICES,
  STATE_TONE,
  VENDOR_EVENTS,
  VENDOR_FILTERS,
  audienceChoices,
  audienceOf,
  createRequest,
  draftError,
  draftFromView,
  emptyEventTriggerDraft,
  needsSenders,
  shownAudience,
  updateRequest,
  type AudienceChoice,
  type DraftError,
  type EventTriggerDraft,
  type FilterName,
  type ModeChoice,
  type SourceChoice,
} from "./model";
import type { EventTriggersModel, IssuedCredentials } from "./use-event-triggers";

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = eventTriggersResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`eventTriggers.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });
const VENDOR_NAME = { github: "GitHub", linear: "Linear", sentry: "Sentry" } as const;
const FAILURE_KEY = {
  denied: "failDenied",
  limit: "failLimit",
  review: "failReview",
  expired: "failExpired",
  notFound: "failNotFound",
  invalid: "failInvalid",
  failed: "failFailed",
} as const;
const LAST_KEY = {
  settled: "lastSettled",
  accepted: "lastAccepted",
  unknown: "lastUnknown",
  expired: "lastExpired",
} as const;
const STATE_KEY = {
  on: "stateOn",
  paused: "statePaused",
  expired: "stateExpired",
  review: "stateReview",
  gone: "stateGone",
} as const;

const expiryLabel = (t: T, days: number) =>
  days === 1 ? tx(t, "expiryOne") : tx(t, "expiryMany", { count: days });

/** The trigger list, the one-time credentials and the last failure. Creating is done by the form. */
export function EventTriggerList({
  model,
  onChanged,
}: {
  model: EventTriggersModel;
  onChanged?(): void;
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState<string | null>(null);
  const busy = model.pending !== null;
  const close = useCallback(() => {
    setEditing(null);
    onChanged?.();
  }, [onChanged]);
  return (
    <View style={styles.stack} testID="event-trigger-list">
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
      {model.issued ? <IssuedBlock issued={model.issued} onDone={model.dismissIssued} /> : null}
      {model.phase === "ready" && model.triggers.length === 0 && !model.issued ? (
        <Text style={styles.hint}>{tx(t, "empty")}</Text>
      ) : null}
      {model.phase === "ready"
        ? model.triggers.map((trigger) =>
            editing === trigger.id ? (
              <EventTriggerForm
                key={trigger.id}
                model={model}
                agentId={trigger.agentId}
                view={trigger}
                onDone={close}
                onCancel={close}
              />
            ) : (
              <TriggerCard
                key={trigger.id}
                trigger={trigger}
                model={model}
                busy={busy}
                onEdit={setEditing}
              />
            ),
          )
        : null}
      {model.failure && model.phase === "ready" ? (
        <Text accessibilityRole="alert" style={styles.error} testID="event-trigger-failure">
          {tx(t, FAILURE_KEY[model.failure.kind], { code: model.failure.code })}
        </Text>
      ) : null}
    </View>
  );
}

function IssuedBlock({ issued, onDone }: { issued: IssuedCredentials; onDone(): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.issued} testID="event-trigger-issued">
      <Text accessibilityRole="alert" style={styles.issuedTitle}>
        {tx(t, "issuedTitle")}
      </Text>
      {issued.name ? <Text style={styles.subject}>{issued.name}</Text> : null}
      <Text style={styles.hint}>{tx(t, "issuedPath")}</Text>
      <Text selectable style={styles.secret} testID="event-trigger-issued-path">
        {issued.path}
      </Text>
      <Text style={styles.hint}>{tx(t, "issuedPathHint")}</Text>
      {issued.token ? (
        <>
          <Text style={styles.hint}>{tx(t, "issuedToken")}</Text>
          <Text selectable style={styles.secret} testID="event-trigger-issued-token">
            {issued.token}
          </Text>
        </>
      ) : null}
      {issued.signingSecret ? (
        <>
          <Text style={styles.hint}>{tx(t, "issuedSigning")}</Text>
          <Text selectable style={styles.secret} testID="event-trigger-issued-signing">
            {issued.signingSecret}
          </Text>
        </>
      ) : null}
      {!issued.token ? <Text style={styles.hint}>{tx(t, "issuedVendorNote")}</Text> : null}
      <Text style={styles.hint}>{tx(t, "issuedPaused")}</Text>
      <Button size="sm" variant="default" style={styles.start} onPress={onDone}>
        {tx(t, "issuedDone")}
      </Button>
    </View>
  );
}

function StatePill({ trigger }: { trigger: EventTriggerViewWire }) {
  const { t } = useTranslation();
  const tone = STATE_TONE[trigger.state];
  const pillStyle = useMemo(() => [styles.pill, styles[`pill_${tone}`]], [tone]);
  const dotStyle = useMemo(() => [styles.pillDot, styles[`dot_${tone}`]], [tone]);
  return (
    <View style={pillStyle} testID={`event-trigger-${trigger.id}-state`}>
      <View style={dotStyle} />
      <Text style={styles.pillText}>{tx(t, STATE_KEY[trigger.state])}</Text>
    </View>
  );
}

function sourceLine(t: T, trigger: EventTriggerViewWire): string {
  if (trigger.source.kind === "webhook") return tx(t, "sourceWebhook");
  return tx(t, "sourceVendor", {
    vendor: VENDOR_NAME[trigger.source.provider],
    events: trigger.source.events.join(", "),
  });
}

/** A trigger in words, for places that list it without its controls. */
export function describeEventTrigger(t: T, trigger: EventTriggerViewWire, limitsSenders: boolean) {
  const { source } = trigger;
  // Null for a generic webhook, which has no sender to name.
  let who: string | null = null;
  if (source.kind === "vendor") {
    if (source.provider === "sentry") who = tx(t, "noSender");
    else if (!limitsSenders) who = tx(t, "sendersUnsupported");
    else who = audienceLine(t, trigger) ?? tx(t, "sendersMissing");
  }
  return {
    source: sourceLine(t, trigger),
    who,
    mode: tx(t, `mode_${trigger.mode}`),
    state: tx(t, STATE_KEY[trigger.state]),
    tone: STATE_TONE[trigger.state],
  };
}

function SecretReplaceForm({
  trigger,
  model,
  busy,
  onClose,
}: {
  trigger: EventTriggerViewWire;
  model: EventTriggersModel;
  busy: boolean;
  onClose(): void;
}) {
  const { t } = useTranslation();
  const [secret, setSecret] = useState("");
  const save = useCallback(async () => {
    if (await model.setSecret(trigger.id, secret)) onClose();
  }, [model, onClose, secret, trigger.id]);
  const submit = useCallback(() => void save(), [save]);
  const valid = secret.length >= 8 && secret.length <= 256;
  return (
    <View style={styles.stack} testID={`event-trigger-${trigger.id}-secret-form`}>
      <Field label={tx(t, "secretNew")}>
        <FormTextInput
          accessibilityLabel={tx(t, "secretNew")}
          initialValue=""
          onChangeText={setSecret}
          size="sm"
          editable={!busy}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={256}
        />
      </Field>
      <View style={styles.row}>
        <Button size="sm" variant="default" disabled={busy || !valid} onPress={submit}>
          {tx(t, "secretSave")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={onClose}>
          {tx(t, "cancel")}
        </Button>
      </View>
    </View>
  );
}

const AUDIENCE_KEY = {
  members: "audienceMembers",
  contributors: "audienceContributors",
  everyone: "audienceEveryone",
  specific: "audienceSpecific",
  keep: "audienceCustom",
} as const;

/** Who the host says may start this trigger, in words. Null for a source with no sender. */
function audienceLine(t: T, trigger: EventTriggerViewWire): string | null {
  const { source } = trigger;
  if (source.kind !== "vendor" || source.provider === "sentry") return null;
  const { audience, people } = audienceOf(source.senders);
  if (audience === "unset") return null;
  if (audience === "specific") return tx(t, "startedByPeople", { people });
  return tx(t, "startedBy", { who: tx(t, AUDIENCE_KEY[audience]) });
}

function CardActions({
  trigger,
  model,
  busy,
  replacing,
  onEdit,
  onReplace,
}: {
  trigger: EventTriggerViewWire;
  model: EventTriggersModel;
  busy: boolean;
  replacing: boolean;
  onEdit(id: string): void;
  onReplace(): void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const toggle = useCallback(
    () => void model.setEnabled(trigger.id, trigger.state !== "on"),
    [model, trigger.id, trigger.state],
  );
  const reviewAgain = useCallback(
    () => void model.update({ action: "update", id: trigger.id }),
    [model, trigger.id],
  );
  const edit = useCallback(() => onEdit(trigger.id), [onEdit, trigger.id]);
  const rotate = useCallback(() => void model.rotate(trigger.id), [model, trigger.id]);
  const ask = useCallback(() => setConfirming(true), []);
  const keep = useCallback(() => setConfirming(false), []);
  const remove = useCallback(() => {
    setConfirming(false);
    void model.remove(trigger.id);
  }, [model, trigger.id]);
  if (confirming) {
    return (
      <View style={styles.row}>
        <Text style={styles.hint}>{tx(t, "removeAsk")}</Text>
        <Button size="sm" variant="destructive" disabled={busy} onPress={remove}>
          {tx(t, "removeYes")}
        </Button>
        <Button size="sm" variant="ghost" onPress={keep}>
          {tx(t, "keep")}
        </Button>
      </View>
    );
  }
  const { state } = trigger;
  const editable = state !== "gone";
  const togglable = state === "on" || state === "paused";
  const toggleKey = state === "on" ? "pause" : "turnOn";
  // Only choosing someone clears this; "Review and keep" alone would change nothing.
  const choose = model.limitsSenders && needsSenders(trigger);
  return (
    <View style={styles.row}>
      {togglable ? (
        <Button size="sm" variant="outline" disabled={busy} onPress={toggle}>
          {model.pending === trigger.id ? tx(t, "working") : tx(t, toggleKey)}
        </Button>
      ) : null}
      {state === "review" && choose ? (
        <Button size="sm" variant="outline" disabled={busy} onPress={edit}>
          {tx(t, "chooseSenders")}
        </Button>
      ) : null}
      {state === "review" && !choose ? (
        <Button size="sm" variant="outline" disabled={busy} onPress={reviewAgain}>
          {tx(t, "review")}
        </Button>
      ) : null}
      {editable ? (
        <Button size="sm" variant="ghost" disabled={busy} onPress={edit}>
          {tx(t, "edit")}
        </Button>
      ) : null}
      {editable && trigger.source.kind === "webhook" ? (
        <Button size="sm" variant="ghost" disabled={busy} onPress={rotate}>
          {tx(t, "rotate")}
        </Button>
      ) : null}
      {editable && trigger.source.kind === "vendor" && !replacing ? (
        <Button size="sm" variant="ghost" disabled={busy} onPress={onReplace}>
          {tx(t, "replaceSecret")}
        </Button>
      ) : null}
      <Button size="sm" variant="ghost" disabled={busy} onPress={ask}>
        {tx(t, "remove")}
      </Button>
    </View>
  );
}

function TriggerCard({
  trigger,
  model,
  busy,
  onEdit,
}: {
  trigger: EventTriggerViewWire;
  model: EventTriggersModel;
  busy: boolean;
  onEdit(id: string): void;
}) {
  const { t } = useTranslation();
  const [replacing, setReplacing] = useState(false);
  const openReplace = useCallback(() => setReplacing(true), []);
  const closeReplace = useCallback(() => setReplacing(false), []);
  const gone = trigger.state === "gone";
  const expiryKey = trigger.state === "expired" ? "expiredOn" : "expiresOn";
  const audience = audienceLine(t, trigger);
  const reviewKey = model.limitsSenders && needsSenders(trigger) ? "sendersMissing" : "reviewNote";
  const deliveries =
    trigger.deliveries === 0
      ? tx(t, "noDeliveries")
      : tx(t, "deliveries", { count: trigger.deliveries });
  return (
    <View style={styles.entry} testID={`event-trigger-${trigger.id}`}>
      <View style={styles.entryHeader}>
        <Text style={styles.subject}>{trigger.name || tx(t, "stateGone")}</Text>
        <StatePill trigger={trigger} />
      </View>
      <Text style={styles.hint}>{sourceLine(t, trigger)}</Text>
      {audience ? <Text style={styles.hint}>{audience}</Text> : null}
      {gone ? null : (
        <>
          <Text style={styles.body}>{trigger.instruction}</Text>
          <Text style={styles.hint}>{tx(t, `mode_${trigger.mode}`)}</Text>
        </>
      )}
      <Text style={styles.hint}>
        {tx(t, expiryKey, { when: new Date(trigger.expiresAt).toLocaleDateString() })}
      </Text>
      <Text style={styles.hint}>
        {deliveries}
        {trigger.last ? ` ${tx(t, LAST_KEY[trigger.last.state])}` : ""}
      </Text>
      {trigger.state === "review" ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, reviewKey)}
        </Text>
      ) : null}
      {gone ? <Text style={styles.hint}>{tx(t, "goneNote")}</Text> : null}
      {replacing ? (
        <SecretReplaceForm trigger={trigger} model={model} busy={busy} onClose={closeReplace} />
      ) : null}
      <CardActions
        trigger={trigger}
        model={model}
        busy={busy}
        replacing={replacing}
        onEdit={onEdit}
        onReplace={openReplace}
      />
    </View>
  );
}

function SwitchRow({
  value,
  onChange,
  label,
  testID,
}: {
  value: boolean;
  onChange(value: boolean): void;
  label: string;
  testID: string;
}) {
  return (
    <View style={styles.switchRow}>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
      <Text style={styles.switchText}>{label}</Text>
    </View>
  );
}

function EventSwitch({
  event,
  on,
  onToggle,
}: {
  event: string;
  on: boolean;
  onToggle(event: string, on: boolean): void;
}) {
  const change = useCallback((value: boolean) => onToggle(event, value), [event, onToggle]);
  return (
    <SwitchRow value={on} onChange={change} label={event} testID={`event-trigger-event-${event}`} />
  );
}

/**
 * Create (no `view`) or edit (`view`) one event trigger. Nothing is preselected. The source, the
 * Act or look-only choice and the signing secret are fixed after creation; the secret is replaced
 * from the card. The host decides everything; this form only asks.
 */
export function EventTriggerForm({
  model,
  agentId,
  view,
  initialSource,
  allowedSources,
  onDone,
  onCancel,
}: {
  model: EventTriggersModel;
  agentId: string;
  view?: EventTriggerViewWire;
  /** Optional starting source when opened from a specific trigger choice (create mode only). */
  initialSource?: SourceChoice;
  /** Optional subset of source choices when opened from a specific trigger choice. */
  allowedSources?: readonly SourceChoice[];
  onDone(): void;
  onCancel(): void;
}) {
  const { t } = useTranslation();
  const editing = view !== undefined;
  const [draft, setDraft] = useState<EventTriggerDraft>(() => {
    if (view) return draftFromView(view);
    const empty = emptyEventTriggerDraft();
    return initialSource ? { ...empty, source: initialSource } : empty;
  });
  const [touched, setTouched] = useState(false);
  const busy = model.pending !== null;
  const { limitsSenders } = model;
  const error: DraftError | null = draftError(draft, editing, limitsSenders);
  const name = useCallback((value: string) => setDraft((d) => ({ ...d, name: value })), []);
  const instruction = useCallback(
    (value: string) => setDraft((d) => ({ ...d, instruction: value })),
    [],
  );
  const secret = useCallback((value: string) => setDraft((d) => ({ ...d, secret: value })), []);
  const mode = useCallback((value: ModeChoice) => setDraft((d) => ({ ...d, mode: value })), []);
  const source = useCallback(
    (value: SourceChoice) =>
      setDraft((d) => ({
        ...d,
        source: value,
        secret: "",
        events: [],
        filters: {},
        audience: null,
        people: "",
      })),
    [],
  );
  const expiry = useCallback(
    (value: number) => setDraft((d) => ({ ...d, expiresInDays: value })),
    [],
  );
  const audience = useCallback(
    (value: AudienceChoice) => setDraft((d) => ({ ...d, audience: value })),
    [],
  );
  const people = useCallback((value: string) => setDraft((d) => ({ ...d, people: value })), []);
  const toggleEvent = useCallback(
    (event: string, on: boolean) =>
      setDraft((d) => ({
        ...d,
        events: on
          ? [...d.events.filter((e) => e !== event), event]
          : d.events.filter((e) => e !== event),
      })),
    [],
  );
  const filter = useCallback(
    (key: FilterName, value: string) =>
      setDraft((d) => ({ ...d, filters: { ...d.filters, [key]: value } })),
    [],
  );
  const submit = useCallback(async () => {
    setTouched(true);
    if (draftError(draft, editing, limitsSenders) !== null) return;
    if (view) {
      const request = updateRequest(view, draft, limitsSenders);
      if (request && (await model.update(request))) onDone();
      return;
    }
    const request = createRequest(agentId, draft, limitsSenders);
    if (request && (await model.create(request))) onDone();
  }, [agentId, draft, editing, limitsSenders, model, onDone, view]);
  const save = useCallback(() => void submit(), [submit]);

  const modeOptions = useMemo<SelectFieldOption<ModeChoice>[]>(
    () => MODE_CHOICES.map((value) => ({ id: value, value, label: tx(t, `mode_${value}`) })),
    [t],
  );
  const sourceOptions = useMemo<SelectFieldOption<SourceChoice>[]>(
    () =>
      (allowedSources ?? SOURCE_CHOICES).map((value) => ({
        id: value,
        value,
        label: tx(t, `source_${value}`),
      })),
    [allowedSources, t],
  );
  const expiryOptions = useMemo<SelectFieldOption<number>[]>(
    () =>
      EXPIRY_CHOICES.map((value) => ({
        id: String(value),
        value,
        label: expiryLabel(t, value),
      })),
    [t],
  );
  const modeDisplay = useMemo(
    () => (draft.mode ? { label: tx(t, `mode_${draft.mode}`) } : null),
    [draft.mode, t],
  );
  const sourceDisplay = useMemo(
    () => (draft.source ? { label: tx(t, `source_${draft.source}`) } : null),
    [draft.source, t],
  );
  const expiryDisplay = useMemo(
    () => (draft.expiresInDays === null ? null : { label: expiryLabel(t, draft.expiresInDays) }),
    [draft.expiresInDays, t],
  );
  const vendor = draft.source && draft.source !== "webhook" ? draft.source : null;
  const shown = touched ? error : null;
  const errorFor = (...keys: DraftError[]) => (shown && keys.includes(shown) ? tx(t, shown) : null);
  return (
    <View style={styles.form} testID="event-trigger-form">
      <Field label={tx(t, "fieldName")} hint={tx(t, "fieldNameHint")} error={errorFor("errName")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldName")}
          initialValue={draft.name}
          onChangeText={name}
          size="sm"
          editable={!busy}
          maxLength={120}
        />
      </Field>
      <Field label={tx(t, "fieldInstruction")} hint={tx(t, "fieldInstructionHint")}>
        <FormTextInput
          accessibilityLabel={tx(t, "fieldInstruction")}
          initialValue={draft.instruction}
          onChangeText={instruction}
          size="sm"
          editable={!busy}
          multiline
          maxLength={700}
        />
      </Field>
      {errorFor("errInstruction", "errTooLong", "errSecretText") ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {errorFor("errInstruction", "errTooLong", "errSecretText")}
        </Text>
      ) : null}
      {editing ? (
        <Text style={styles.hint}>
          {tx(t, `mode_${view.mode}`)} · {sourceLine(t, view)}
        </Text>
      ) : (
        <>
          <SelectField
            label={tx(t, "fieldMode")}
            size="sm"
            value={draft.mode}
            selectedDisplay={modeDisplay}
            options={modeOptions}
            onChange={mode}
            placeholder={tx(t, "modePlaceholder")}
            emptyText={tx(t, "modePlaceholder")}
            disabled={busy}
            testID="event-trigger-mode"
            triggerTestID="event-trigger-mode-button"
          />
          {errorFor("errMode") ? <Text style={styles.error}>{errorFor("errMode")}</Text> : null}
          <SelectField
            label={tx(t, "fieldSource")}
            size="sm"
            value={draft.source}
            selectedDisplay={sourceDisplay}
            options={sourceOptions}
            onChange={source}
            placeholder={tx(t, "sourcePlaceholder")}
            emptyText={tx(t, "sourcePlaceholder")}
            disabled={busy}
            testID="event-trigger-source"
            triggerTestID="event-trigger-source-button"
          />
          {errorFor("errSource") ? <Text style={styles.error}>{errorFor("errSource")}</Text> : null}
        </>
      )}
      {vendor ? (
        <View style={styles.stack} key={vendor}>
          {!editing ? (
            <Field
              label={tx(t, "fieldSecret")}
              hint={tx(t, "fieldSecretHint", { vendor: VENDOR_NAME[vendor] })}
              error={errorFor("errSecret")}
            >
              <FormTextInput
                accessibilityLabel={tx(t, "fieldSecret")}
                initialValue={draft.secret}
                onChangeText={secret}
                size="sm"
                editable={!busy}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={256}
              />
            </Field>
          ) : null}
          <Text style={styles.label}>{tx(t, "fieldEvents")}</Text>
          <Text style={styles.hint}>{tx(t, "fieldEventsHint")}</Text>
          {VENDOR_EVENTS[vendor].map((event) => (
            <EventSwitch
              key={event}
              event={event}
              on={draft.events.includes(event)}
              onToggle={toggleEvent}
            />
          ))}
          {errorFor("errEvents") ? <Text style={styles.error}>{errorFor("errEvents")}</Text> : null}
          <AudienceFields
            draft={draft}
            supported={limitsSenders}
            disabled={busy}
            error={errorFor("errSenders", "errPeople")}
            onAudience={audience}
            onPeople={people}
          />
          <Text style={styles.hint}>{tx(t, "filtersHint")}</Text>
          {VENDOR_FILTERS[vendor].map((key) => (
            <FilterField
              key={key}
              name={key}
              value={draft.filters[key] ?? ""}
              disabled={busy}
              onChange={filter}
            />
          ))}
        </View>
      ) : null}
      <SelectField
        label={tx(t, editing ? "fieldExpiryRenew" : "fieldExpiry")}
        size="sm"
        value={draft.expiresInDays}
        selectedDisplay={expiryDisplay}
        options={expiryOptions}
        onChange={expiry}
        placeholder={tx(t, "expiryPlaceholder")}
        emptyText={tx(t, "expiryPlaceholder")}
        hint={tx(t, "expiryHint")}
        disabled={busy}
        testID="event-trigger-expiry"
        triggerTestID="event-trigger-expiry-button"
      />
      {errorFor("errExpiry") ? <Text style={styles.error}>{errorFor("errExpiry")}</Text> : null}
      <Text style={styles.hint}>{tx(t, "safety")}</Text>
      {model.failure ? (
        <Text accessibilityRole="alert" style={styles.error} testID="event-trigger-form-failure">
          {tx(t, FAILURE_KEY[model.failure.kind], { code: model.failure.code })}
        </Text>
      ) : null}
      <View style={styles.row}>
        <Button size="sm" variant="default" disabled={busy} onPress={save}>
          {busy ? tx(t, "working") : tx(t, editing ? "saveChanges" : "save")}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onPress={onCancel}>
          {tx(t, "cancel")}
        </Button>
      </View>
    </View>
  );
}

/** Who can start it. GitHub and Linear name a person; Sentry does not, and says so. */
function AudienceFields({
  draft,
  supported,
  disabled,
  error,
  onAudience,
  onPeople,
}: {
  draft: EventTriggerDraft;
  supported: boolean;
  disabled: boolean;
  error: string | null;
  onAudience(value: AudienceChoice): void;
  onPeople(value: string): void;
}) {
  const { t } = useTranslation();
  const choices = audienceChoices(draft.source, draft.events);
  const shown = shownAudience(draft);
  const options = useMemo<SelectFieldOption<AudienceChoice>[]>(
    () =>
      audienceChoices(draft.source, draft.events).map((value) => ({
        id: value,
        value,
        label: tx(t, AUDIENCE_KEY[value]),
      })),
    [draft.events, draft.source, t],
  );
  const display = useMemo(() => (shown ? { label: tx(t, AUDIENCE_KEY[shown]) } : null), [shown, t]);
  if (choices.length === 0) {
    return draft.source === "sentry" ? <Text style={styles.hint}>{tx(t, "noSender")}</Text> : null;
  }
  if (!supported) return <Text style={styles.hint}>{tx(t, "sendersUnsupported")}</Text>;
  const peopleLabel = tx(t, draft.source === "linear" ? "fieldPeopleLinear" : "fieldPeopleGithub");
  return (
    <View style={styles.stack}>
      <SelectField
        label={tx(t, "fieldAudience")}
        size="sm"
        value={shown === "keep" ? null : shown}
        selectedDisplay={display}
        options={options}
        onChange={onAudience}
        placeholder={tx(t, "audiencePlaceholder")}
        emptyText={tx(t, "audiencePlaceholder")}
        hint={tx(
          t,
          shown === "members" || shown === "contributors" ? "audienceHintMembers" : "audienceHint",
        )}
        disabled={disabled}
        testID="event-trigger-audience"
        triggerTestID="event-trigger-audience-button"
      />
      {shown === "specific" ? (
        <Field label={peopleLabel} hint={tx(t, "peopleHint")}>
          <FormTextInput
            accessibilityLabel={peopleLabel}
            initialValue={draft.people}
            onChangeText={onPeople}
            size="sm"
            editable={!disabled}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </Field>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

function FilterField({
  name,
  value,
  disabled,
  onChange,
}: {
  name: FilterName;
  value: string;
  disabled: boolean;
  onChange(name: FilterName, value: string): void;
}) {
  const { t } = useTranslation();
  const change = useCallback((text: string) => onChange(name, text), [name, onChange]);
  return (
    <Field label={tx(t, `filter_${name}`)}>
      <FormTextInput
        accessibilityLabel={tx(t, `filter_${name}`)}
        initialValue={value}
        onChangeText={change}
        size="sm"
        editable={!disabled}
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={100}
      />
    </Field>
  );
}

const styles = StyleSheet.create((theme) => ({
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
  body: { color: theme.colors.foreground, fontSize: theme.fontSize.sm, flexShrink: 1 },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  label: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  secret: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontFamily: "monospace",
    flexShrink: 1,
    maxWidth: "100%",
  },
  issued: {
    gap: theme.spacing[1],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.statusWarning,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.statusWarningTint,
  },
  issuedTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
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
  pill_success: {
    backgroundColor: theme.colors.statusSuccessTint,
    borderColor: theme.colors.statusSuccess,
  },
  pill_warning: {
    backgroundColor: theme.colors.statusWarningTint,
    borderColor: theme.colors.statusWarning,
  },
  pill_muted: { backgroundColor: theme.colors.surface3, borderColor: theme.colors.border },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  dot_success: { backgroundColor: theme.colors.statusSuccess },
  dot_warning: { backgroundColor: theme.colors.statusWarning },
  dot_muted: { backgroundColor: theme.colors.foregroundMuted },
  pillText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  switchRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  switchText: {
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
