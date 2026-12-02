import { z } from "zod";

/**
 * Finite daily voice allowance for Free and paid tiers, carried as a sibling
 * capability (`ambleVoiceDaily`) beside the strict v1 `ambleVoice` object rather than
 * inside it. Keeping it separate is what lets older clients keep parsing v1:
 * `remainingMs` here may exceed the v1 300_000 ms bound (Pro 3_600_000, Amble AI
 * 18_000_000). Optional and additive; a client that does not know the key ignores it.
 */
export const ManagedVoiceDailySchema = z
  .object({
    version: z.literal(1),
    tier: z.enum(["free", "pro"]),
    limitMs: z.number().int().min(0).max(18_000_000),
    remainingMs: z.number().int().min(0).max(18_000_000),
    resetAt: z.iso.datetime({ offset: true }),
    expiresAt: z.iso.datetime({ offset: true }),
    allowed: z.boolean(),
  })
  .strict()
  .refine((value) => value.allowed === value.remainingMs > 0);
export type ManagedVoiceDaily = z.infer<typeof ManagedVoiceDailySchema>;

/** Service deadlines are never extended from a device's predicted daily reset. */
export function isManagedVoiceDailyCurrent(value: ManagedVoiceDaily, now = Date.now()): boolean {
  const expires = Date.parse(value.expiresAt);
  const reset = Date.parse(value.resetAt);
  return expires > now && expires <= now + 120_000 && reset > now && reset <= now + 86_400_000;
}
