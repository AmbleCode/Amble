import type * as HealthKit from "@kingstinct/react-native-healthkit";
import { DAILY_METRICS, healthReadTypes, localDay, SLEEP_TYPE, sleepNights } from "./health";
import type { HealthCategory } from "./settings";
import { PhoneDataError, type PhoneDataSources } from "./sources";

// Loaded on first use: a build without the Health entitlement has no native module to import.
const healthKit = () => require("@kingstinct/react-native-healthkit") as typeof HealthKit;

/** Shows the system's Health sheet for the chosen categories. Apple never says what was refused. */
export async function requestHealthAccess(categories: readonly HealthCategory[]): Promise<boolean> {
  const kit = healthKit();
  if (!kit.isHealthDataAvailable()) return false;
  await kit.requestAuthorization({
    toRead: healthReadTypes(categories) as never,
  });
  return true;
}

function describeWorkout(workout: {
  startDate: Date | string;
  endDate: Date | string;
  workoutActivityType: number;
  totalEnergyBurned?: unknown;
  totalDistance?: unknown;
}) {
  const { WorkoutActivityType } = healthKit();
  const entry: Record<string, unknown> = {
    start: new Date(workout.startDate).toISOString(),
    end: new Date(workout.endDate).toISOString(),
    activity: WorkoutActivityType[workout.workoutActivityType],
  };
  if (workout.totalEnergyBurned) entry.energy = workout.totalEnergyBurned;
  if (workout.totalDistance) entry.distance = workout.totalDistance;
  return entry;
}

export const healthSource: PhoneDataSources["health"] = {
  async summary(categories, days) {
    const kit = healthKit();
    if (!kit.isHealthDataAvailable()) {
      throw new PhoneDataError("unsupported", "Apple Health is not available on this device.");
    }
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - (days - 1));
    start.setHours(0, 0, 0, 0);
    const date = { startDate: start, endDate: end };

    const daily: Record<string, unknown[]> = {};
    for (const metric of DAILY_METRICS) {
      if (!categories.includes(metric.category)) continue;
      const rows = await kit.queryStatisticsCollectionForQuantity(
        metric.identifier as "HKQuantityTypeIdentifierStepCount",
        metric.kind === "sum"
          ? ["cumulativeSum"]
          : ["discreteAverage", "discreteMin", "discreteMax"],
        start,
        { day: 1 },
        { filter: { date }, unit: metric.unit as "count" },
      );
      daily[metric.name] = rows.flatMap((row): Record<string, unknown>[] => {
        if (!row.startDate) return [];
        const day = localDay(new Date(row.startDate));
        if (metric.kind === "sum") {
          return row.sumQuantity ? [{ date: day, total: row.sumQuantity.quantity }] : [];
        }
        return row.averageQuantity
          ? [
              {
                date: day,
                average: row.averageQuantity.quantity,
                low: row.minimumQuantity?.quantity,
                high: row.maximumQuantity?.quantity,
              },
            ]
          : [];
      });
    }

    let sleep;
    if (categories.includes("sleep")) {
      const samples = await kit.queryCategorySamples(SLEEP_TYPE, {
        filter: { date },
        limit: 5_000,
        ascending: true,
      });
      sleep = sleepNights(
        samples.map((sample) => ({
          value: Number(sample.value),
          start: new Date(sample.startDate),
          end: new Date(sample.endDate),
        })),
      );
    }

    let workouts;
    if (categories.includes("workouts")) {
      const found = await kit.queryWorkoutSamples({
        filter: { date },
        limit: 100,
        ascending: false,
      });
      workouts = found.map(describeWorkout);
    }

    return {
      from: localDay(start),
      to: localDay(end),
      daily,
      ...(sleep ? { sleep } : {}),
      ...(workouts ? { workouts } : {}),
      // Apple hides refusals: a category with no rows may be one the person did not allow.
      note: "Missing values may mean no data or no permission.",
    };
  },
};
