import type { ScheduleCadence } from "@getpaseo/protocol/schedule/types";

export type RunFrequencyValue = "off" | "15m" | "30m" | "hourly" | "daily" | "custom";
export type RunFrequencyPreset = Exclude<RunFrequencyValue, "off" | "custom">;

export const RUN_FREQUENCY_CRON: Record<RunFrequencyPreset, string> = {
  "15m": "*/15 * * * *",
  "30m": "*/30 * * * *",
  hourly: "0 * * * *",
  daily: "0 9 * * *",
};

export const RUN_FREQUENCY_VALUES: readonly RunFrequencyPreset[] = [
  "15m",
  "30m",
  "hourly",
  "daily",
];

function normalizedCron(cadence: ScheduleCadence): string | null {
  if (cadence.type !== "cron") return null;
  return cadence.expression.trim().replace(/\s+/g, " ");
}

/** The picker value for a saved cadence. Anything outside the presets opens the full scheduler. */
export function runFrequencyValue(cadence: ScheduleCadence | null | undefined): RunFrequencyValue {
  if (!cadence) return "off";
  const expression = normalizedCron(cadence);
  if (!expression) return "custom";
  for (const value of RUN_FREQUENCY_VALUES) {
    if (RUN_FREQUENCY_CRON[value] === expression) return value;
  }
  return "custom";
}

export function cadenceForRunFrequency(
  value: RunFrequencyPreset,
  timeZone: string,
): Extract<ScheduleCadence, { type: "cron" }> {
  return { type: "cron", expression: RUN_FREQUENCY_CRON[value], timezone: timeZone };
}

export function runFrequencyLabel(value: RunFrequencyValue, t: (key: string) => string): string {
  switch (value) {
    case "15m":
      return t("Every 15 minutes");
    case "30m":
      return t("Every 30 minutes");
    case "hourly":
      return t("Every hour");
    case "daily":
      return t("Every day at 9:00");
    case "custom":
      return t("Custom schedule");
    default:
      return t("Off");
  }
}

/** Matches the host's Bots usage hold background-work kind. */
const USAGE_HOLD_KIND = "usage-hold";

/** The host's "Paused until 9:40 PM (usage limit)" for a Bot whose wakes wait for usage. */
export function usageHoldText(
  items: readonly { kind: string; description: string | null }[] | null | undefined,
): string | null {
  return items?.find((item) => item.kind === USAGE_HOLD_KIND)?.description ?? null;
}
