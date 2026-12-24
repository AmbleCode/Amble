import type { BotProactivitySettings } from "@getpaseo/protocol/bot-proactivity";
import { RUN_FREQUENCY_VALUES, type RunFrequencyPreset } from "../bot-dock/run-frequency";

type LookSlot = BotProactivitySettings["lookTimes"][number];

/** One picker for when Bots look on their own: times of day, or one of the run-frequency presets. */
export type LookChoice =
  | "never"
  | "morning"
  | "afternoon"
  | "evening"
  | "morning-evening"
  | "all-day"
  | RunFrequencyPreset;

export const TIME_OF_DAY_CHOICES = [
  "morning",
  "afternoon",
  "evening",
  "morning-evening",
  "all-day",
] as const satisfies readonly LookChoice[];
export const LOOK_CHOICES: readonly LookChoice[] = [
  "never",
  ...TIME_OF_DAY_CHOICES,
  ...RUN_FREQUENCY_VALUES,
];

const SLOTS_OF: Record<(typeof TIME_OF_DAY_CHOICES)[number], readonly LookSlot[]> = {
  morning: ["morning"],
  afternoon: ["afternoon"],
  evening: ["evening"],
  "morning-evening": ["morning", "evening"],
  "all-day": ["morning", "afternoon", "evening"],
};

/** The choice a saved setting shows as, or null for a mix of times the picker has no row for. */
export function lookChoiceOf(
  settings: Pick<BotProactivitySettings, "lookTimes" | "lookEvery">,
): LookChoice | null {
  if (settings.lookEvery) return settings.lookEvery;
  if (settings.lookTimes.length === 0) return "never";
  const times = new Set(settings.lookTimes);
  return (
    TIME_OF_DAY_CHOICES.find((choice) => {
      const slots = SLOTS_OF[choice];
      return slots.length === times.size && slots.every((slot) => times.has(slot));
    }) ?? null
  );
}

/** What to save for a choice. A schedule replaces the times of day, and the other way round. */
export function lookSettingsOf(
  choice: LookChoice,
): Pick<BotProactivitySettings, "lookTimes" | "lookEvery"> {
  if (choice === "never") return { lookTimes: [], lookEvery: null };
  if ((TIME_OF_DAY_CHOICES as readonly string[]).includes(choice))
    return {
      lookTimes: [...SLOTS_OF[choice as (typeof TIME_OF_DAY_CHOICES)[number]]],
      lookEvery: null,
    };
  return { lookTimes: [], lookEvery: choice as RunFrequencyPreset };
}
