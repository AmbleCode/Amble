// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, test } from "vitest";

import { ScheduleCadenceSchema, ScheduleTargetSchema } from "./types.js";

describe("ScheduleCadenceSchema", () => {
  test("accepts existing UTC cron cadence without a time zone", () => {
    expect(ScheduleCadenceSchema.parse({ type: "cron", expression: "0 9 * * *" })).toEqual({
      type: "cron",
      expression: "0 9 * * *",
    });
  });

  test("accepts timezone-aware cron cadence", () => {
    expect(
      ScheduleCadenceSchema.parse({
        type: "cron",
        expression: "0 9 * * *",
        timezone: "America/New_York",
      }),
    ).toEqual({
      type: "cron",
      expression: "0 9 * * *",
      timezone: "America/New_York",
    });
  });

  test("accepts a usage-reset cadence with a connection and an anchor", () => {
    const cadence = {
      type: "atReset" as const,
      connectionId: "claude-work",
      anchorResetsAt: "2026-02-01T05:00:00.000Z",
    };
    expect(ScheduleCadenceSchema.parse(cadence)).toEqual(cadence);
  });

  test("rejects a usage-reset cadence with no connection or no anchor", () => {
    expect(
      ScheduleCadenceSchema.safeParse({
        type: "atReset",
        connectionId: " ",
        anchorResetsAt: "2026-02-01T05:00:00.000Z",
      }).success,
    ).toBe(false);
    expect(
      ScheduleCadenceSchema.safeParse({
        type: "atReset",
        connectionId: "claude-work",
        anchorResetsAt: "not-a-time",
      }).success,
    ).toBe(false);
  });
});

describe("schedule provider options", () => {
  const target = (value: unknown) => ({
    type: "new-agent",
    config: { provider: "codex", cwd: "/approved", providerOptions: { value } },
  });

  test("still accepts every shape an older save could hold", () => {
    const saved = (providerOptions: Record<string, unknown>) => ({
      type: "new-agent",
      config: { provider: "codex", cwd: "/approved", providerOptions },
    });
    const options = {
      effort: "high",
      budget: 12.5,
      flags: { fast: true, nested: { list: [1, "two", null, { three: 3 }] } },
      none: null,
    };
    expect(ScheduleTargetSchema.parse(saved(options))).toEqual(saved(options));
    expect(ScheduleTargetSchema.parse(saved({}))).toEqual(saved({}));
  });

  test("preserves nested JSON provider settings", () => {
    const input = target({ enabled: true, limit: 4, hints: ["safe", null] });
    expect(ScheduleTargetSchema.parse(input)).toEqual(input);
  });

  test.each([undefined, () => undefined, NaN, Infinity, 1n])(
    "rejects options that JSON transport would change or drop: %s",
    (value) => expect(ScheduleTargetSchema.safeParse(target(value)).success).toBe(false),
  );
});

describe("ScheduleTargetSchema modeCeiling", () => {
  const target = (modeCeiling?: number) => ({
    type: "new-agent" as const,
    config: {
      provider: "claude",
      cwd: "/repo",
      ...(modeCeiling === undefined ? {} : { modeCeiling }),
    },
  });

  test("keeps an optional 1-4 permission ceiling and accepts its absence", () => {
    expect(ScheduleTargetSchema.parse(target(3))).toMatchObject({ config: { modeCeiling: 3 } });
    expect(ScheduleTargetSchema.parse(target())).not.toHaveProperty("config.modeCeiling");
  });

  test("rejects an out-of-range ceiling", () => {
    expect(ScheduleTargetSchema.safeParse(target(0)).success).toBe(false);
    expect(ScheduleTargetSchema.safeParse(target(5)).success).toBe(false);
  });
});
