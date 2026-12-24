// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useEffect, useMemo, useReducer, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import CalendarClock from "lucide-react-native/icons/calendar-clock";
import { StyleSheet } from "react-native-unistyles";
import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";
import type { ControlSize } from "@/components/ui/control-geometry";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Field, FormTextInput } from "@/components/ui/form-field";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import {
  buildRepeatExpression,
  CADENCE_PRESET_OPTIONS,
  normalizeScheduleFormCadence,
  REPEAT_SHAPE_LABELS,
  repeatShapeHasTime,
  resolveCronPresetId,
  resolveRepeatSelection,
} from "@/schedules/schedule-cadence-options";
import { scheduleClockPreview } from "@/features/events-and-schedules/schedules-ux/clock-change";
import { buildTimeZoneOptions } from "@/schedules/schedule-timezone-options";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { describeCron, formatCadence, validateCron } from "@/utils/schedule-format";

type CronCadence = Extract<ScheduleCadence, { type: "cron" }>;

export interface CadenceEditorProps {
  value: ScheduleCadence;
  onChange: (next: ScheduleCadence) => void;
  error?: string;
  size?: ControlSize;
  /**
   * Reports the Time field's validation so the sheet can block submission. A partial or
   * out-of-range time never rewrites the cadence, so without this a submit would silently keep
   * the previous cron.
   */
  onTimeErrorChange?: (error: string | null) => void;
}

const TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value);
}

function formatTime(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

function parseTime(text: string): { hour: number; minute: number } | null {
  const match = TIME_PATTERN.exec(text.trim());
  if (!match) {
    return null;
  }
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour > 23 || minute > 59) {
    return null;
  }
  return { hour, minute };
}

function buildCronCadence(expression: string, timeZone: string): CronCadence {
  return { type: "cron", expression, timezone: timeZone };
}

interface CadenceClockPreview {
  next: string[];
  clockChange: string | null;
}

/** The next planned runs and clock change shown under the cadence controls. */
function previewCadenceClock(input: {
  expression: string;
  timeZone: string;
  unavailable: boolean;
}): CadenceClockPreview {
  if (input.unavailable || !input.expression) return { next: [], clockChange: null };
  const preview = scheduleClockPreview({
    expression: input.expression,
    timeZone: input.timeZone,
    now: new Date(),
  });
  return { next: preview.next, clockChange: preview.clockChange };
}

/**
 * Everything the cadence controls need to render, owned by `useCadenceController`. The sheet
 * renders the Repeat/Time/zone row and its description bar in the main body, then places the raw
 * cron controls under Advanced; one controller keeps both in step.
 */
export interface CadenceController {
  /** A fixed one-time run: only its time is shown, and it cannot be retimed here. */
  oneShotAt: string | null;
  /** A run tied to the connection's usage window: shown, never rewritten here. */
  isReset: boolean;
  presetValue: string | null;
  presetOptions: SelectFieldOption<string>[];
  presetDisplay: SelectFieldDisplay;
  onPresetChange: (presetId: string) => void;
  showTime: boolean;
  timeText: string;
  timeError: string | null;
  onTimeChange: (text: string) => void;
  timeResetKey: number;
  timeZone: string;
  timeZoneOptions: SelectFieldOption<string>[];
  onTimeZoneChange: (zone: string) => void;
  showCronToggle: boolean;
  cronRevealed: boolean;
  onToggleCronRevealed: () => void;
  showCronField: boolean;
  cronText: string;
  onCronChange: (text: string) => void;
  cronResetKey: number;
  /** Human description of the stored expression, or null while it is invalid. */
  preview: string | null;
  /** The next few planned run times in the chosen time zone. */
  nextRuns: string[];
  /** What the next clock change does to the schedule, when one falls within the year. */
  clockChange: string | null;
  /** Blocking message for the current cron expression (from the sheet or local validation). */
  error: string | null;
}

/**
 * Present the stored cron cadence as Repeat + Time + Time zone, with the raw 5-field expression
 * kept available beside them. The preset select and the raw expression keep their existing ids and
 * behavior, so a custom expression is edited as exactly the bytes the user wrote and is never
 * rounded into a preset. The cadence still stores an IANA zone, so DST behavior is unchanged.
 */
export function useCadenceController({
  value,
  onChange,
  error,
  onTimeErrorChange,
}: CadenceEditorProps): CadenceController {
  const { t } = useTranslation();
  const presetOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      CADENCE_PRESET_OPTIONS.map((option) => ({
        id: option.id,
        value: option.id,
        label: t(option.labelKey),
        testID: `schedule-cadence-preset-${option.id}`,
      })),
    [t],
  );
  const deviceTimeZone = useMemo(getDeviceTimeZone, []);
  const normalizedValue = normalizeScheduleFormCadence(value, deviceTimeZone);
  const isReset = normalizedValue.type === "atReset";
  const oneShotAt = normalizedValue.type === "at" ? normalizedValue.at : null;
  const initialCronExpression = normalizedValue.type === "cron" ? normalizedValue.expression : "";
  const initialSelection = resolveRepeatSelection(initialCronExpression);
  const [cronText, setCronText] = useState(() => initialCronExpression);
  const [timeText, setTimeText] = useState(() =>
    formatTime(initialSelection.hour, initialSelection.minute),
  );
  // Separate reset keys so editing one control can refresh the other without stealing focus from
  // the one the person is typing in.
  const [cronResetKey, bumpCronResetKey] = useReducer((key: number) => key + 1, 0);
  const [timeResetKey, bumpTimeResetKey] = useReducer((key: number) => key + 1, 0);
  // A custom expression is editable immediately; a recognized one keeps the raw field behind an
  // explicit control so the simple Repeat/Time/zone view stays the default.
  const [cronRevealed, setCronRevealed] = useState(() => initialSelection.shape === "custom");

  const timeZone =
    normalizedValue.type === "cron" ? (normalizedValue.timezone ?? deviceTimeZone) : deviceTimeZone;
  const trimmedCron = cronText.trim();
  const localCronError = trimmedCron ? validateCron(trimmedCron) : null;
  const effectiveError = error ?? localCronError;
  const selection = resolveRepeatSelection(trimmedCron);
  const showTime = !isReset && repeatShapeHasTime(selection.shape);
  const showRawCron = !isReset && (selection.shape === "custom" || cronRevealed);
  // A partial or out-of-range time must be visible and must block submit; it never rewrites the
  // cadence, so silence here would submit the previous expression as if the edit were accepted.
  const timeError = showTime && parseTime(timeText) === null ? "Enter a time like 09:00" : null;
  useEffect(() => {
    onTimeErrorChange?.(timeError);
  }, [onTimeErrorChange, timeError]);
  // The description reads the stored expression, not the in-progress time: a rejected time edit
  // must not look like a cadence that was accepted.
  let preview: string | null;
  if (isReset) preview = "When usage resets";
  else if (effectiveError) preview = null;
  else
    preview =
      describeCron({ type: "cron", expression: trimmedCron, timezone: timeZone }) ?? trimmedCron;

  const clockPreview = useMemo(
    () =>
      previewCadenceClock({
        expression: trimmedCron,
        timeZone,
        unavailable: isReset || Boolean(effectiveError),
      }),
    [effectiveError, isReset, timeZone, trimmedCron],
  );
  const currentCadence = useMemo<CronCadence>(
    () => buildCronCadence(trimmedCron, timeZone),
    [timeZone, trimmedCron],
  );
  const selectedPresetId = resolveCronPresetId(currentCadence);
  const selectedPresetDisplay = useMemo(() => {
    const preset = presetOptions.find((option) => option.id === selectedPresetId);
    if (preset) {
      return { label: preset.label };
    }
    // A timed expression whose time no longer matches a preset still reads as its shape.
    if (repeatShapeHasTime(selection.shape)) {
      return {
        label: `${REPEAT_SHAPE_LABELS[selection.shape]} ${formatTime(selection.hour, selection.minute)}`,
      };
    }
    return { label: t("schedules.custom") };
  }, [presetOptions, selectedPresetId, selection.hour, selection.minute, selection.shape, t]);

  const timeZoneOptions = useMemo<SelectFieldOption<string>[]>(
    () =>
      buildTimeZoneOptions(timeZone).map((zone) => ({
        id: zone,
        value: zone,
        label: zone,
        testID: `schedule-cadence-timezone-option-${zone}`,
      })),
    [timeZone],
  );

  const emit = useCallback(
    (expression: string, nextTimeZone: string) => {
      if (oneShotAt !== null || isReset) return;
      onChange(buildCronCadence(expression, nextTimeZone));
    },
    [isReset, onChange, oneShotAt],
  );

  const handlePresetChange = useCallback(
    (presetId: string) => {
      const preset = CADENCE_PRESET_OPTIONS.find((option) => option.id === presetId);
      if (!preset) {
        return;
      }
      setCronText(preset.expression);
      const parsed = resolveRepeatSelection(preset.expression);
      setTimeText(formatTime(parsed.hour, parsed.minute));
      bumpCronResetKey();
      bumpTimeResetKey();
      emit(preset.expression, timeZone);
    },
    [emit, timeZone],
  );

  const handleTimeChange = useCallback(
    (text: string) => {
      setTimeText(text);
      const parsedTime = parseTime(text);
      if (!parsedTime || !showTime) {
        return;
      }
      const expression = buildRepeatExpression({
        shape: selection.shape,
        hour: parsedTime.hour,
        minute: parsedTime.minute,
      });
      if (!expression) {
        return;
      }
      setCronText(expression);
      // Refresh the raw cron field to the rewritten expression.
      bumpCronResetKey();
      emit(expression, timeZone);
    },
    [emit, selection.shape, showTime, timeZone],
  );

  const handleCronChange = useCallback(
    (text: string) => {
      setCronText(text);
      emit(text.trim(), timeZone);
      const parsed = resolveRepeatSelection(text.trim());
      if (repeatShapeHasTime(parsed.shape)) {
        setTimeText(formatTime(parsed.hour, parsed.minute));
        // Keep the Time field in step with an expression typed by hand.
        bumpTimeResetKey();
      }
    },
    [emit, timeZone],
  );

  const handleTimeZoneChange = useCallback(
    (zone: string) => {
      setCronText(trimmedCron);
      emit(trimmedCron, zone);
    },
    [emit, trimmedCron],
  );

  const handleToggleCronRevealed = useCallback(() => {
    setCronRevealed((current) => !current);
  }, []);

  return {
    oneShotAt,
    isReset,
    presetValue: selectedPresetId === "custom" ? null : selectedPresetId,
    presetOptions,
    presetDisplay: selectedPresetDisplay,
    onPresetChange: handlePresetChange,
    showTime,
    timeText,
    timeError,
    onTimeChange: handleTimeChange,
    timeResetKey,
    timeZone,
    timeZoneOptions,
    onTimeZoneChange: handleTimeZoneChange,
    showCronToggle: !isReset && selection.shape !== "custom",
    cronRevealed,
    onToggleCronRevealed: handleToggleCronRevealed,
    showCronField: showRawCron,
    cronText,
    onCronChange: handleCronChange,
    cronResetKey,
    preview,
    nextRuns: clockPreview.next,
    clockChange: clockPreview.clockChange,
    error: isReset ? null : effectiveError,
  };
}

/** Repeat + Time + Time zone on one row, with the live description bar beneath. */
export function CadenceFields({
  controller,
  size = "md",
}: {
  controller: CadenceController;
  size?: ControlSize;
}): ReactElement {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const summaryText = controller.error ?? controller.preview ?? "";
  const timeZoneDisplay = useMemo(() => ({ label: controller.timeZone }), [controller.timeZone]);
  if (controller.oneShotAt !== null) {
    return (
      <Field label="Run once">
        <Text testID="schedule-one-shot-time">
          {formatCadence({ type: "at", at: controller.oneShotAt })}
        </Text>
      </Field>
    );
  }
  if (controller.isReset) {
    return (
      <Field label="Run once">
        <Text testID="schedule-reset-cadence">When usage resets</Text>
      </Field>
    );
  }
  return (
    <View style={styles.stack}>
      <View style={[styles.fieldsRow, compact && styles.fieldsRowCompact]}>
        <View style={styles.fieldItem}>
          <SelectField
            label="Repeat"
            value={controller.presetValue}
            selectedDisplay={controller.presetDisplay}
            options={controller.presetOptions}
            onChange={controller.onPresetChange}
            placeholder={t("schedules.selectCadence")}
            emptyText={t("schedules.noCadences")}
            searchable={false}
            title="Repeat"
            size={size}
            triggerTestID="schedule-cadence-preset-trigger"
          />
        </View>

        {controller.showTime ? (
          <View style={styles.fieldItem}>
            <Field label="Time" error={controller.timeError} testID="schedule-cadence-time-field">
              <FormTextInput
                size={size}
                testID="schedule-cadence-time"
                accessibilityLabel="Time"
                initialValue={controller.timeText}
                resetKey={`cadence-time-${controller.timeResetKey}`}
                onChangeText={controller.onTimeChange}
                placeholder="09:00"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
              />
            </Field>
          </View>
        ) : null}

        <View style={styles.fieldItem}>
          <SelectField
            label="Time zone"
            value={controller.timeZone}
            selectedDisplay={timeZoneDisplay}
            options={controller.timeZoneOptions}
            onChange={controller.onTimeZoneChange}
            placeholder="Select time zone"
            emptyText="No time zones found"
            searchable
            searchPlaceholder="Search time zones..."
            title="Time zone"
            size={size}
            triggerTestID="schedule-cadence-timezone-trigger"
          />
        </View>
      </View>

      <View style={styles.summaryBar}>
        <CalendarClock size={16} color={styles.summaryIcon.color} />
        <Text
          style={controller.error ? styles.summaryError : styles.summaryText}
          numberOfLines={1}
          testID="schedule-cadence-summary"
        >
          {summaryText}
        </Text>
      </View>

      {controller.nextRuns.length > 0 || controller.clockChange ? (
        <View style={styles.previewBar} testID="schedule-cadence-preview">
          {controller.nextRuns.length > 0 ? (
            <Text style={styles.previewText} testID="schedule-cadence-next-runs">
              {`Planned runs: ${controller.nextRuns.join(", ")}`}
            </Text>
          ) : null}
          {controller.clockChange ? (
            <Text style={styles.previewText} testID="schedule-cadence-clock-change">
              {`At the clock change: ${controller.clockChange}`}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** The raw cron toggle and expression field. Lives under Advanced in the schedule form. */
export function CadenceCronEditor({
  controller,
  size = "md",
}: {
  controller: CadenceController;
  size?: ControlSize;
}): ReactElement | null {
  const { t } = useTranslation();
  const cronToggleState = useMemo(
    () => ({ expanded: controller.cronRevealed }),
    [controller.cronRevealed],
  );
  if (controller.oneShotAt !== null || controller.isReset) return null;
  return (
    <View style={styles.stack}>
      {controller.showCronToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={cronToggleState}
          onPress={controller.onToggleCronRevealed}
          testID="schedule-cadence-cron-toggle"
          style={styles.cronToggle}
        >
          <Text style={styles.cronToggleText}>
            {controller.cronRevealed ? "Hide cron expression" : "Edit cron expression"}
          </Text>
        </Pressable>
      ) : null}

      {controller.showCronField ? (
        <Field label={t("schedules.cron")} testID="schedule-cadence-cron-field">
          <FormTextInput
            size={size}
            testID="cadence-cron-expression"
            accessibilityLabel={t("schedules.cron")}
            initialValue={controller.cronText}
            resetKey={`cadence-cron-${controller.cronResetKey}`}
            onChangeText={controller.onCronChange}
            placeholder="0 9 * * *"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            style={styles.cronInput}
          />
        </Field>
      ) : null}
    </View>
  );
}

/** The full cadence block for surfaces without a separate Advanced section (heartbeat edit). */
export function CadenceEditor(props: CadenceEditorProps): ReactElement {
  const controller = useCadenceController(props);
  return (
    <View style={styles.stack}>
      <CadenceFields controller={controller} size={props.size} />
      <CadenceCronEditor controller={controller} size={props.size} />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  stack: {
    gap: theme.spacing[3],
  },
  // One row of three on desktop; stacked on compact so a phone keeps readable controls.
  fieldsRow: {
    flexDirection: "row",
    gap: theme.spacing[3],
  },
  fieldsRowCompact: {
    flexDirection: "column",
  },
  fieldItem: {
    flex: 1,
    minWidth: 0,
  },
  summaryBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  summaryIcon: {
    color: theme.colors.foregroundMuted,
  },
  previewBar: {
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[3],
  },
  previewText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  summaryText: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  summaryError: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
  },
  cronInput: {
    fontFamily: theme.fontFamily.mono,
  },
  cronToggle: {
    alignSelf: "flex-start",
    minHeight: 32,
    justifyContent: "center",
  },
  cronToggleText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
