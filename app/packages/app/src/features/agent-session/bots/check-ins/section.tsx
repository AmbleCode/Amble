import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { botsCheckInsResources } from "@/i18n/resources/bots-check-ins";
import { usePaneCardStyle } from "../settings/pane-rows";
import { timeLabel } from "../utility-pages/activity-model";
import { runFrequencyLabel, type RunFrequencyPreset } from "../bot-dock/run-frequency";
import {
  CADENCE_CHOICES,
  checkInDraftError,
  checkInItems,
  emptyCheckInDraft,
  itemDismissalKey,
  FOCUS_MAX,
  SUBJECT_MAX,
  type CheckInDraft,
  type CheckInDraftError,
  type CheckInFailure,
  type CheckInItem,
  type CheckInResult,
  type CheckInTrigger,
} from "./model";
import { getDeviceCheckInDismissals, useCheckInDismissals } from "./dismissals";
import type { CheckInEntry, CheckInsModel } from "./use-check-ins";

const TRIGGERS: readonly CheckInTrigger[] = ["schedule", "source", "manual"];
const DRAFT_ERROR_KEY: Record<CheckInDraftError, string> = {
  subject_required: "errSubject",
  subject_too_long: "errTooLong",
  focus_too_long: "errTooLong",
  secret: "errSecret",
  trigger_required: "errTrigger",
  cadence_required: "errCadence",
  source_in_tasks: "sourceNote",
};
const FAILURE_KEY: Record<CheckInFailure, string> = {
  busy: "errBusy",
  paused: "errPaused",
  floor: "errFloor",
  cap: "errCap",
  denied: "denied",
  duplicate: "errDuplicate",
  failed: "errFailed",
};

type T = ReturnType<typeof useTranslation>["t"];
const DEFAULTS: Record<string, string> = botsCheckInsResources.en;
const tx = (t: T, key: string, values?: Record<string, unknown>) =>
  t(`botsCheckIns.${key}`, { defaultValue: DEFAULTS[key] ?? key, ...values });

/**
 * COMPAT(eventTriggers, ADR-0184): on a host that can manage event triggers the picker's When
 * something changes opens this editor instead of handing off to Tasks. Older hosts pass nothing and
 * keep the hand-off.
 */
export interface EventTriggerEditorSlot {
  /** This Bot's event triggers. */
  list: ReactNode;
  /** The create form; `done` closes the picker. */
  form?(done: () => void): ReactNode;
}

export function CheckInsSection({
  model,
  onManage,
  onOpenTasks,
  eventTriggers,
}: {
  model: CheckInsModel;
  onManage(): void;
  onOpenTasks(): void;
  eventTriggers?: EventTriggerEditorSlot;
}) {
  const { t } = useTranslation();
  const [formOpen, setFormOpen] = useState(false);
  const open = useCallback(() => setFormOpen(true), []);
  const close = useCallback(() => setFormOpen(false), []);
  const created = useCallback(
    async (draft: CheckInDraft) => {
      const ok = await model.create(draft);
      if (ok) setFormOpen(false);
    },
    [model],
  );
  const busy = model.pending !== null;
  const cardStyle = usePaneCardStyle(styles.card, styles.plain);
  return (
    <View style={cardStyle} testID="bot-check-ins">
      <Text style={styles.hint}>{tx(t, "hint")}</Text>
      {model.phase === "loading" && <Text style={styles.hint}>{tx(t, "loading")}</Text>}
      {model.phase === "unavailable" && (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, model.failure?.kind === "denied" ? "denied" : "unavailable")}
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
      {model.phase === "ready" && model.entries.length === 0 && !formOpen && (
        <Text style={styles.hint}>{tx(t, "empty")}</Text>
      )}
      {model.phase === "ready" && <CheckInItemList model={model} />}
      {model.phase === "ready" &&
        model.entries.map((entry) => (
          <CheckInCard key={entry.row.id} entry={entry} model={model} busy={busy} />
        ))}
      {eventTriggers?.list}
      <CheckInHistory model={model} />
      {model.hidden > 0 && (
        <Button size="sm" variant="ghost" style={styles.start} onPress={onManage}>
          {tx(t, "more", { count: model.hidden })}
        </Button>
      )}
      {model.failure && model.phase !== "unavailable" && (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, FAILURE_KEY[model.failure.kind], {
            code: model.failure.code,
            name: model.failure.name,
          })}
        </Text>
      )}
      {model.phase === "ready" && !formOpen && (
        <Button size="sm" variant="outline" style={styles.start} disabled={busy} onPress={open}>
          {tx(t, "add")}
        </Button>
      )}
      {model.phase === "ready" && formOpen && (
        <CheckInForm
          busy={busy}
          onSave={created}
          onCancel={close}
          onOpenTasks={onOpenTasks}
          eventForm={eventTriggers?.form}
        />
      )}
    </View>
  );
}

/** What the latest host-recorded runs said needs the Owner. Hide is remembered on this device only. */
function CheckInItemList({ model }: { model: CheckInsModel }) {
  const { t } = useTranslation();
  const hidden = useCheckInDismissals();
  const items = useMemo(() => checkInItems(model.entries, hidden), [model.entries, hidden]);
  if (items.length === 0) return null;
  return (
    <View style={styles.items} testID="bot-check-in-items" accessibilityRole="list">
      <Text style={styles.subject}>{tx(t, "itemsTitle")}</Text>
      {items.map((item) => (
        <CheckInItemRow key={item.key} item={item} model={model} />
      ))}
    </View>
  );
}

function CheckInItemRow({ item, model }: { item: CheckInItem; model: CheckInsModel }) {
  const { t } = useTranslation();
  const work = useCallback(() => model.workOnIt(item), [model, item]);
  const hidden = useCheckInDismissals();
  const liked = hidden.has(usefulKey(item.key));
  const hide = useCallback(() => {
    void getDeviceCheckInDismissals().add(itemDismissalKey(item.key));
    model.answered();
  }, [item.key, model]);
  const useful = useCallback(() => {
    void model.feedback(item, true).then((saved) => {
      if (saved) void getDeviceCheckInDismissals().add(usefulKey(item.key));
      return saved;
    });
  }, [item, model]);
  const notUseful = useCallback(() => {
    void model.feedback(item, false).then((saved) => {
      if (saved) void getDeviceCheckInDismissals().add(itemDismissalKey(item.key));
      return saved;
    });
  }, [item, model]);
  const note = model.itemNote?.key === item.key ? model.itemNote : null;
  return (
    <View style={styles.entry} testID={`bot-check-in-item-${item.scheduleId}`}>
      <Text style={styles.hint}>{tx(t, "itemFrom", { subject: item.subject })}</Text>
      <Text selectable style={styles.excerpt}>
        {item.text}
      </Text>
      <View style={styles.row}>
        <Button size="sm" variant="outline" onPress={work}>
          {tx(t, "itemWork")}
        </Button>
        <Button
          size="sm"
          variant={liked ? "secondary" : "ghost"}
          disabled={model.pending !== null || liked}
          onPress={useful}
        >
          {tx(t, "itemUseful")}
        </Button>
        <Button size="sm" variant="ghost" disabled={model.pending !== null} onPress={notUseful}>
          {tx(t, "itemNotUseful")}
        </Button>
        <Button size="sm" variant="ghost" onPress={hide}>
          {tx(t, "itemHide")}
        </Button>
      </View>
      {note && (
        <Text
          accessibilityRole={note.kind === "error" ? "alert" : undefined}
          style={note.kind === "error" ? styles.error : styles.hint}
        >
          {note.kind === "staged" && tx(t, "itemStaged")}
          {note.kind === "already" && tx(t, "itemStagedAlready")}
          {note.kind === "error" &&
            tx(t, "errStage", { code: note.code ?? "CHECK_IN_UNAVAILABLE" })}
        </Text>
      )}
    </View>
  );
}

const usefulKey = (key: string) => `useful:${key}`.slice(0, 400);
function resumeLabel(paused: boolean, unanswered: boolean | undefined): string {
  if (!paused) return "pause";
  return unanswered ? "turnOn" : "resume";
}

/** The points every check-in on this chat reads; editable, one a line. */
function LearnedPoints({ model }: { model: CheckInsModel }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const text = model.learned.join("\n");
  const edit = useCallback(() => setDraft(text), [text]);
  const cancel = useCallback(() => setDraft(null), []);
  const save = useCallback(() => {
    if (draft === null) return;
    void model.saveLearned(draft.split("\n")).then((saved) => {
      if (saved) setDraft(null);
      return saved;
    });
  }, [draft, model]);
  return (
    <View style={styles.entry} testID="bot-check-in-learned">
      <Text style={styles.subject}>{tx(t, "learnedTitle")}</Text>
      {draft === null ? (
        <>
          <Text selectable style={text ? styles.excerpt : styles.hint}>
            {text || tx(t, "learnedEmpty")}
          </Text>
          <Button size="sm" variant="ghost" style={styles.start} onPress={edit}>
            {tx(t, "learnedEdit")}
          </Button>
        </>
      ) : (
        <>
          <FormTextInput
            accessibilityLabel={tx(t, "learnedTitle")}
            initialValue={text}
            onChangeText={setDraft}
            size="sm"
            multiline
          />
          <View style={styles.row}>
            <Button size="sm" disabled={model.pending !== null} onPress={save}>
              {tx(t, "learnedSave")}
            </Button>
            <Button size="sm" variant="ghost" onPress={cancel}>
              {tx(t, "cancel")}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

/** What was learned and what the last checks found, once the check-ins are read. */
function CheckInHistory({ model }: { model: CheckInsModel }) {
  if (model.phase !== "ready" || model.entries.length === 0) return null;
  return (
    <>
      <LearnedPoints model={model} />
      <RecentChecks entries={model.entries} />
    </>
  );
}

/** The last few checks across this chat's check-ins, newest first. */
function RecentChecks({ entries }: { entries: CheckInEntry[] }) {
  const { t } = useTranslation();
  const rows = entries
    .flatMap((entry) => (entry.recent ?? []).map((run) => ({ run, row: entry.row })))
    .sort((a, b) => Date.parse(b.run.at) - Date.parse(a.run.at))
    .slice(0, 5);
  if (rows.length === 0) return null;
  return (
    <View style={styles.entry} testID="bot-check-in-recent">
      <Text style={styles.subject}>{tx(t, "recentTitle")}</Text>
      {rows.map(({ run, row }) => (
        <Text key={`${row.id}:${run.at}`} style={styles.hint} numberOfLines={2}>
          {`${timeLabel(run.at) ?? ""} · ${row.subject} · ${recentOutcome(t, run)}`}
        </Text>
      ))}
    </View>
  );
}
function recentOutcome(t: T, run: CheckInResult): string {
  if (run.status === "running") return tx(t, "recentRunning");
  if (run.status === "failed") return tx(t, "recentFailed");
  return run.needs ?? tx(t, "recentNothing");
}

function CheckInCard({
  entry,
  model,
  busy,
}: {
  entry: CheckInEntry;
  model: CheckInsModel;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const { row, result } = entry;
  const [confirming, setConfirming] = useState(false);
  const mine = model.pending === row.id;
  const now = useCallback(() => model.runNow(row.id), [model, row.id]);
  const toggle = useCallback(
    () => model.setPaused(row.id, !row.paused),
    [model, row.id, row.paused],
  );
  const ask = useCallback(() => setConfirming(true), []);
  const keep = useCallback(() => setConfirming(false), []);
  const remove = useCallback(() => {
    setConfirming(false);
    model.remove(row.id);
  }, [model, row.id]);
  const when = timeLabel(result?.at) ?? "";
  let trigger: string;
  if (row.trigger === "manual") trigger = tx(t, "statusManual");
  else if (row.cadence) trigger = runFrequencyLabel(row.cadence, (key) => t(key));
  else trigger = tx(t, "customSchedule");
  const next = timeLabel(row.nextRunAt);
  let last: string;
  if (!entry.resultKnown) last = tx(t, "resultUnknown");
  else if (!result) last = tx(t, "noRun");
  else if (result.status === "running") last = tx(t, "resultRunning", { when });
  else if (result.status === "failed") last = tx(t, "resultFailed", { when });
  else last = tx(t, "resultFinished", { when });
  return (
    <View style={styles.entry} testID={`bot-check-in-${row.id}`}>
      <View style={styles.entryHeader}>
        <Text style={styles.subject} numberOfLines={2}>
          {row.subject}
        </Text>
        {row.trigger === "schedule" && (
          <StatusBadge
            label={tx(t, row.paused ? "statusPaused" : "statusOn")}
            variant={row.paused ? "muted" : "success"}
          />
        )}
      </View>
      <Text style={styles.hint}>
        {trigger}
        {row.trigger === "schedule" && next ? ` · ${tx(t, "next", { when: next })}` : ""}
      </Text>
      <Text style={styles.hint}>{last}</Text>
      {entry.unanswered ? (
        <Text accessibilityRole="alert" style={styles.hint}>
          {tx(t, "unanswered")}
        </Text>
      ) : null}
      {result?.excerpt ? (
        <Text selectable style={styles.excerpt}>
          {result.excerpt}
        </Text>
      ) : null}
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
          <Button size="sm" variant="outline" disabled={busy} onPress={now}>
            {mine ? tx(t, "working") : tx(t, "now")}
          </Button>
          {row.trigger === "schedule" && (
            <Button size="sm" variant="ghost" disabled={busy} onPress={toggle}>
              {tx(t, resumeLabel(row.paused, entry.unanswered))}
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onPress={ask}>
            {tx(t, "remove")}
          </Button>
        </View>
      )}
    </View>
  );
}

function CheckInForm({
  busy,
  onSave,
  onCancel,
  onOpenTasks,
  eventForm,
}: {
  busy: boolean;
  onSave(draft: CheckInDraft): Promise<void>;
  onCancel(): void;
  onOpenTasks(): void;
  eventForm?: NonNullable<EventTriggerEditorSlot["form"]>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<CheckInDraft>(emptyCheckInDraft);
  const [touched, setTouched] = useState(false);
  const subject = useCallback((value: string) => setDraft((d) => ({ ...d, subject: value })), []);
  const focus = useCallback((value: string) => setDraft((d) => ({ ...d, focus: value })), []);
  const trigger = useCallback(
    (value: CheckInTrigger) => setDraft((d) => ({ ...d, trigger: value })),
    [],
  );
  const cadence = useCallback(
    (value: RunFrequencyPreset) => setDraft((d) => ({ ...d, cadence: value })),
    [],
  );
  const error = checkInDraftError(draft);
  const save = useCallback(() => {
    setTouched(true);
    if (checkInDraftError(draft) === null) void onSave(draft);
  }, [draft, onSave]);
  const triggerOptions = useMemo<SelectFieldOption<CheckInTrigger>[]>(
    () =>
      TRIGGERS.map((value) => ({
        id: value,
        value,
        label: tx(t, `trigger_${value}`),
      })),
    [t],
  );
  const cadenceOptions = useMemo<SelectFieldOption<RunFrequencyPreset>[]>(
    () =>
      CADENCE_CHOICES.map((value) => ({
        id: value,
        value,
        label: runFrequencyLabel(value, (key) => t(key)),
      })),
    [t],
  );
  const triggerDisplay = useMemo(
    () => (draft.trigger ? { label: tx(t, `trigger_${draft.trigger}`) } : null),
    [draft.trigger, t],
  );
  const cadenceDisplay = useMemo(
    () => (draft.cadence ? { label: runFrequencyLabel(draft.cadence, (key) => t(key)) } : null),
    [draft.cadence, t],
  );
  // A source trigger is a Task, not a schedule: the exact source is reviewed there.
  const sourceChosen = draft.trigger === "source";
  // COMPAT(eventTriggers, ADR-0184): a capable host edits the trigger here; an older one hands off.
  const eventMode = sourceChosen && eventForm !== undefined;
  const showError = touched || sourceChosen;
  return (
    <View style={styles.form} testID="bot-check-in-form">
      {/* When comes first: it decides which of the fields below apply. */}
      <SelectField
        label={tx(t, "trigger")}
        size="sm"
        value={draft.trigger}
        selectedDisplay={triggerDisplay}
        options={triggerOptions}
        onChange={trigger}
        placeholder={tx(t, "triggerPlaceholder")}
        emptyText={tx(t, "triggerPlaceholder")}
        disabled={busy}
        testID="bot-check-in-trigger"
        triggerTestID="bot-check-in-trigger-button"
      />
      {draft.trigger === "schedule" && (
        <SelectField
          label={tx(t, "cadence")}
          size="sm"
          value={draft.cadence}
          selectedDisplay={cadenceDisplay}
          options={cadenceOptions}
          onChange={cadence}
          placeholder={tx(t, "cadencePlaceholder")}
          emptyText={tx(t, "cadencePlaceholder")}
          hint={tx(t, "cadenceFloor")}
          disabled={busy}
          testID="bot-check-in-cadence"
          triggerTestID="bot-check-in-cadence-button"
        />
      )}
      {draft.trigger === "manual" && <Text style={styles.hint}>{tx(t, "manualNote")}</Text>}
      {eventMode && eventForm(onCancel)}
      {sourceChosen && !eventMode && (
        <View style={styles.stack}>
          <Text style={styles.hint}>{tx(t, "sourceNote")}</Text>
          <Button size="sm" variant="outline" style={styles.start} onPress={onOpenTasks}>
            {tx(t, "sourceOpen")}
          </Button>
        </View>
      )}
      {!eventMode && (
        <>
          <Field label={tx(t, "subject")} hint={tx(t, "subjectHint")}>
            <FormTextInput
              accessibilityLabel={tx(t, "subject")}
              initialValue={draft.subject}
              onChangeText={subject}
              size="sm"
              editable={!busy}
              maxLength={SUBJECT_MAX + 40}
            />
          </Field>
          <Field label={tx(t, "focus")} hint={tx(t, "focusHint")}>
            <FormTextInput
              accessibilityLabel={tx(t, "focus")}
              initialValue={draft.focus}
              onChangeText={focus}
              size="sm"
              editable={!busy}
              multiline
              maxLength={FOCUS_MAX + 100}
            />
          </Field>
        </>
      )}
      {showError && error && !sourceChosen && (
        <Text accessibilityRole="alert" style={styles.error}>
          {tx(t, DRAFT_ERROR_KEY[error])}
        </Text>
      )}
      {!eventMode && (
        <>
          <Text style={styles.hint}>{tx(t, "safety")}</Text>
          <View style={styles.row}>
            <Button size="sm" variant="default" disabled={busy || sourceChosen} onPress={save}>
              {busy ? tx(t, "working") : tx(t, "save")}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onPress={onCancel}>
              {tx(t, "cancel")}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  // On the settings pane background: the card's spacing without its border and fill.
  plain: {
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[1],
    paddingVertical: theme.spacing[2],
  },
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
  },
  stack: { gap: theme.spacing[2] },
  items: { gap: theme.spacing[2] },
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
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  excerpt: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    marginBottom: theme.spacing[2],
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  form: {
    gap: theme.spacing[3],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
}));
