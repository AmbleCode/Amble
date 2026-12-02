import { expect, test } from "vitest";
import { z } from "zod";
import { ManagedVoiceCapabilitySchema } from "./managed-voice.js";
import { ManagedVoiceDailySchema, isManagedVoiceDailyCurrent } from "./managed-voice-daily.js";

const daily = (overrides: Record<string, unknown> = {}) => ({
  version: 1,
  tier: "pro",
  limitMs: 3_600_000,
  remainingMs: 3_600_000,
  resetAt: "2026-09-15T00:00:00Z",
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
  allowed: true,
  ...overrides,
});

test("accepts a finite paid allowance beyond the v1 300_000 ms bound", () => {
  expect(ManagedVoiceDailySchema.safeParse(daily()).success).toBe(true);
  expect(
    ManagedVoiceDailySchema.safeParse(daily({ limitMs: 18_000_000, remainingMs: 18_000_000 }))
      .success,
  ).toBe(true);
});

test("rejects an allowance above the paid ceiling, inconsistent allowed, or extra keys", () => {
  expect(ManagedVoiceDailySchema.safeParse(daily({ limitMs: 18_000_001 })).success).toBe(false);
  expect(ManagedVoiceDailySchema.safeParse(daily({ remainingMs: 0, allowed: true })).success).toBe(
    false,
  );
  expect(ManagedVoiceDailySchema.safeParse(daily({ remainingMs: 1, allowed: false })).success).toBe(
    false,
  );
  expect(ManagedVoiceDailySchema.safeParse({ ...daily(), extra: 1 }).success).toBe(false);
});

test("is current only inside the service window", () => {
  const now = Date.parse("2026-09-14T12:00:00Z");
  const value = ManagedVoiceDailySchema.parse(
    daily({ expiresAt: new Date(now + 90_000).toISOString() }),
  );
  expect(isManagedVoiceDailyCurrent(value, now)).toBe(true);
  expect(isManagedVoiceDailyCurrent(value, now + 120_000)).toBe(false);
});

test.each([7_200_000, 14_400_000])(
  "older %i ms daily parsers can ignore five-hour reporting while strict-v1 voice stays valid",
  (oldLimit) => {
    const oldDailySchema = z
      .object({
        ...ManagedVoiceDailySchema.shape,
        limitMs: z.number().int().min(0).max(oldLimit),
        remainingMs: z.number().int().min(0).max(oldLimit),
      })
      .strict()
      .refine((value) => value.allowed === value.remainingMs > 0);
    const capabilities = {
      ambleVoice: {
        version: 1,
        code: "ready",
        usage: {
          tier: "pro",
          remainingMs: null,
          allowed: true,
          maxAudioMs: 120_000,
          expiresAt: daily().expiresAt,
          resetAt: daily().resetAt,
        },
      },
      ambleVoiceDaily: daily({ limitMs: 18_000_000, remainingMs: 18_000_000 }),
    };
    expect(oldDailySchema.safeParse(capabilities.ambleVoiceDaily).success).toBe(false);
    expect(ManagedVoiceCapabilitySchema.safeParse(capabilities.ambleVoice).success).toBe(true);
    expect(ManagedVoiceDailySchema.safeParse(capabilities.ambleVoiceDaily).success).toBe(true);
    expect(
      oldDailySchema.safeParse(daily({ limitMs: oldLimit, remainingMs: oldLimit })).success,
    ).toBe(true);
  },
);
