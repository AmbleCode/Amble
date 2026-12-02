import { describe, expect, test } from "vitest";
import {
  RUN_FREQUENCY_CRON,
  cadenceForRunFrequency,
  runFrequencyLabel,
  runFrequencyValue,
} from "./run-frequency";

const t = (key: string) => key;

describe("run frequency", () => {
  test("maps each preset to a cron expression in the device time zone", () => {
    for (const value of ["15m", "30m", "hourly", "daily"] as const) {
      expect(cadenceForRunFrequency(value, "America/Chicago")).toEqual({
        type: "cron",
        expression: RUN_FREQUENCY_CRON[value],
        timezone: "America/Chicago",
      });
    }
  });

  test("recognizes saved presets and leaves other cadences for the full editor", () => {
    expect(runFrequencyValue({ type: "cron", expression: "*/30  *  * * *" })).toBe("30m");
    expect(runFrequencyValue({ type: "cron", expression: "0 9 * * *" })).toBe("daily");
    expect(runFrequencyValue({ type: "cron", expression: "15 7 * * 2" })).toBe("custom");
    expect(runFrequencyValue({ type: "every", everyMs: 60_000 })).toBe("custom");
    expect(runFrequencyValue(null)).toBe("off");
  });

  test("names every picker value", () => {
    expect(runFrequencyLabel("15m", t)).toBe("Every 15 minutes");
    expect(runFrequencyLabel("30m", t)).toBe("Every 30 minutes");
    expect(runFrequencyLabel("hourly", t)).toBe("Every hour");
    expect(runFrequencyLabel("daily", t)).toBe("Every day at 9:00");
    expect(runFrequencyLabel("custom", t)).toBe("Custom schedule");
    expect(runFrequencyLabel("off", t)).toBe("Off");
  });
});
