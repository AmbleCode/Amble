/**
 * Reads what Apple Health itself computes: daily totals, sleep per night and workouts.
 *
 * Daily totals are read rather than raw samples.
 * Includes MIT-licensed work, Copyright (c) 2026 kaishi00. See legal/third-party-notices.txt.
 */
import type { HealthCategory } from "./settings";

export interface DailyMetric {
  name: string;
  category: HealthCategory;
  identifier: string;
  /** A total for the day, or the day's average, lowest and highest reading. */
  kind: "sum" | "stats";
  unit: string;
}

export const DAILY_METRICS: readonly DailyMetric[] = [
  metric("steps", "activity", "StepCount", "sum", "count"),
  metric("distance_m", "activity", "DistanceWalkingRunning", "sum", "m"),
  metric("active_energy_kcal", "activity", "ActiveEnergyBurned", "sum", "kcal"),
  metric("exercise_min", "activity", "AppleExerciseTime", "sum", "min"),
  metric("flights_climbed", "activity", "FlightsClimbed", "sum", "count"),
  metric("heart_rate_bpm", "heart", "HeartRate", "stats", "count/min"),
  metric("resting_heart_rate_bpm", "heart", "RestingHeartRate", "stats", "count/min"),
  metric("heart_rate_variability_ms", "heart", "HeartRateVariabilitySDNN", "stats", "ms"),
  metric("weight_kg", "body", "BodyMass", "stats", "kg"),
  metric("body_fat_fraction", "body", "BodyFatPercentage", "stats", "%"),
  metric("height_m", "body", "Height", "stats", "m"),
];

function metric(
  name: string,
  category: HealthCategory,
  identifier: string,
  kind: DailyMetric["kind"],
  unit: string,
): DailyMetric {
  return { name, category, identifier: `HKQuantityTypeIdentifier${identifier}`, kind, unit };
}

export const SLEEP_TYPE = "HKCategoryTypeIdentifierSleepAnalysis";

/** The read permissions the chosen categories need, and nothing more. */
export function healthReadTypes(categories: readonly HealthCategory[]): string[] {
  const types = DAILY_METRICS.filter((entry) => categories.includes(entry.category)).map(
    (entry) => entry.identifier,
  );
  if (categories.includes("sleep")) types.push(SLEEP_TYPE);
  if (categories.includes("workouts")) types.push("HKWorkoutTypeIdentifier");
  return types;
}

export interface SleepSample {
  /** HealthKit's sleep analysis value: 0 in bed, 1 asleep, 2 awake, 3 core, 4 deep, 5 REM. */
  value: number;
  start: Date;
  end: Date;
}

export interface SleepNight {
  /** The day the person woke up. */
  date: string;
  asleepMinutes: number;
  inBedMinutes: number;
}

const ASLEEP = new Set([1, 3, 4, 5]);

function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Overlapping samples (a watch and a phone both record) count once. */
function coveredMinutes(samples: readonly SleepSample[]): number {
  const ordered = [...samples].sort((a, b) => a.start.getTime() - b.start.getTime());
  let total = 0;
  let coveredTo = 0;
  for (const sample of ordered) {
    const start = Math.max(sample.start.getTime(), coveredTo);
    const end = sample.end.getTime();
    if (end > start) total += end - start;
    coveredTo = Math.max(coveredTo, end);
  }
  return Math.round(total / 60_000);
}

/** One line per night. Sleep that ends before 6pm belongs to that day. */
export function sleepNights(samples: readonly SleepSample[]): SleepNight[] {
  const nights = new Map<string, SleepSample[]>();
  for (const sample of samples) {
    const shifted = new Date(sample.end.getTime() + 6 * 3_600_000);
    const day = localDay(shifted);
    nights.set(day, [...(nights.get(day) ?? []), sample]);
  }
  return [...nights]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, entries]) => ({
      date,
      asleepMinutes: coveredMinutes(entries.filter((entry) => ASLEEP.has(entry.value))),
      inBedMinutes: coveredMinutes(entries.filter((entry) => entry.value !== 2)),
    }));
}

export { localDay };
