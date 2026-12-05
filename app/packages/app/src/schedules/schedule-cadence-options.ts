// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";
import { everyMsToParts } from "@/utils/schedule-format";

type CronCadence = Extract<ScheduleCadence, { type: "cron" }>;
export type NormalizedScheduleCadence = Exclude<
  ScheduleCadence,
  { type: "every" } | { type: "atReset" }
>;

export interface CadencePresetOption {
  id: string;
  label: string;
  expression: string;
}

export const CUSTOM_CRON_PRESET_ID = "custom";

export const CADENCE_PRESET_OPTIONS: CadencePresetOption[] = [
  { id: "every-minute", label: "Every minute", expression: "* * * * *" },
  { id: "every-hour", label: "Every hour", expression: "0 * * * *" },
  { id: "daily-9", label: "Daily 9:00", expression: "0 9 * * *" },
  { id: "weekdays-9", label: "Weekdays 9:00", expression: "0 9 * * 1-5" },
  { id: "mondays-9", label: "Mondays 9:00", expression: "0 9 * * 1" },
];

/**
 * The Repeat shapes behind the preset select. `CADENCE_PRESET_OPTIONS` keeps its fixed-time labels
 * (so existing preset ids and display copy are unchanged); these shapes let the separate Time
 * control describe an expression whose time no longer matches a preset.
 */
export type RepeatShape =
  | "interval-minute"
  | "interval-hour"
  | "daily"
  | "weekdays"
  | "mondays"
  | "custom";

export const REPEAT_SHAPE_LABELS: Record<RepeatShape, string> = {
  "interval-minute": "Every minute",
  "interval-hour": "Every hour",
  daily: "Daily",
  weekdays: "Weekdays",
  mondays: "Mondays",
  custom: "Custom cron",
};

export interface RepeatSelection {
  shape: RepeatShape;
  hour: number;
  minute: number;
}

export const DEFAULT_REPEAT_TIME = { hour: 9, minute: 0 } as const;

/**
 * Decode an expression into a Repeat shape plus its literal time. Returns `custom` unless the
 * expression exactly matches a supported shape, so an arbitrary cron is edited as-is instead of
 * being rounded into a preset.
 */
export function resolveRepeatSelection(expression: string): RepeatSelection {
  const trimmed = expression.trim();
  if (trimmed === "* * * * *") {
    return { shape: "interval-minute", ...DEFAULT_REPEAT_TIME };
  }
  if (trimmed === "0 * * * *") {
    return { shape: "interval-hour", ...DEFAULT_REPEAT_TIME };
  }
  const parts = trimmed.split(/\s+/);
  if (parts.length === 5) {
    const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
    if (dayOfMonth === "*" && month === "*" && /^\d+$/.test(minute) && /^\d+$/.test(hour)) {
      const minuteValue = Number.parseInt(minute, 10);
      const hourValue = Number.parseInt(hour, 10);
      if (minuteValue <= 59 && hourValue <= 23) {
        if (dayOfWeek === "*") return { shape: "daily", hour: hourValue, minute: minuteValue };
        if (dayOfWeek === "1-5") {
          return { shape: "weekdays", hour: hourValue, minute: minuteValue };
        }
        if (dayOfWeek === "1") return { shape: "mondays", hour: hourValue, minute: minuteValue };
      }
    }
  }
  return { shape: "custom", ...DEFAULT_REPEAT_TIME };
}

/**
 * Build the exact 5-field expression for a Repeat shape and time. Returns null for `custom`, whose
 * expression the caller must not rewrite.
 */
export function buildRepeatExpression(selection: RepeatSelection): string | null {
  const hour = Math.min(23, Math.max(0, Math.round(selection.hour)));
  const minute = Math.min(59, Math.max(0, Math.round(selection.minute)));
  switch (selection.shape) {
    case "interval-minute":
      return "* * * * *";
    case "interval-hour":
      return "0 * * * *";
    case "daily":
      return `${minute} ${hour} * * *`;
    case "weekdays":
      return `${minute} ${hour} * * 1-5`;
    case "mondays":
      return `${minute} ${hour} * * 1`;
    case "custom":
      return null;
  }
}

/** A shape needs a time control only when its expression carries a literal time. */
export function repeatShapeHasTime(shape: RepeatShape): boolean {
  return shape === "daily" || shape === "weekdays" || shape === "mondays";
}

export function resolveCronPresetId(cadence: CronCadence | NormalizedScheduleCadence): string {
  if (cadence.type !== "cron") return CUSTOM_CRON_PRESET_ID;
  const expression = cadence.expression.trim();
  return (
    CADENCE_PRESET_OPTIONS.find((option) => option.expression === expression)?.id ??
    CUSTOM_CRON_PRESET_ID
  );
}

export function resolveCronPresetDisplay(cadence: CronCadence): { label: string } {
  return {
    label:
      CADENCE_PRESET_OPTIONS.find((option) => option.id === resolveCronPresetId(cadence))?.label ??
      "Custom cron",
  };
}

export function normalizeScheduleFormCadence(
  cadence: ScheduleCadence,
  timezone: string,
): NormalizedScheduleCadence {
  if (cadence.type === "at") return cadence;
  // The form has no "when usage resets" shape; editing one starts from its known window end,
  // which the person can keep as a fixed time or change.
  if (cadence.type === "atReset") return { type: "at", at: cadence.anchorResetsAt };
  if (cadence.type === "cron") {
    return { ...cadence, timezone: cadence.timezone ?? timezone };
  }

  return {
    type: "cron",
    expression: everyMsToCronExpression(cadence.everyMs),
    timezone,
  };
}

function everyMsToCronExpression(everyMs: number): string {
  const { value, unit } = everyMsToParts(everyMs);
  if (unit === "minutes") {
    return value === 1 ? "* * * * *" : `*/${Math.min(value, 59)} * * * *`;
  }
  if (unit === "hours") {
    return value === 1 ? "0 * * * *" : `0 */${Math.min(value, 23)} * * *`;
  }
  return value === 1 ? "0 9 * * *" : `0 9 */${Math.min(value, 31)} * *`;
}
