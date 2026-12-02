import { z } from "zod";

export const ManagedVoiceUsageSchema = z
  .object({
    tier: z.enum(["guest", "free", "pro"]),
    remainingMs: z.number().int().min(0).max(300_000).nullable(),
    resetAt: z.iso.datetime({ offset: true }),
    expiresAt: z.iso.datetime({ offset: true }),
    maxAudioMs: z.literal(120_000),
    allowed: z.boolean(),
  })
  .strict()
  .refine((value) =>
    value.tier === "pro"
      ? value.remainingMs === null && value.allowed
      : value.remainingMs !== null && value.allowed === value.remainingMs > 0,
  );
export type ManagedVoiceUsage = z.infer<typeof ManagedVoiceUsageSchema>;

export const ManagedVoiceLeaseSchema = z
  .object({
    ...ManagedVoiceUsageSchema.shape,
    tier: z.enum(["free", "pro"]),
    leaseId: z.uuid(),
    hostId: z.uuid(),
    token: z.string().regex(/^lv1_[a-f0-9]{64}$/),
  })
  .strict()
  .refine(
    (value) =>
      ManagedVoiceUsageSchema.safeParse({
        tier: value.tier,
        remainingMs: value.remainingMs,
        resetAt: value.resetAt,
        expiresAt: value.expiresAt,
        maxAudioMs: value.maxAudioMs,
        allowed: value.allowed,
      }).success,
  );
export type ManagedVoiceLease = z.infer<typeof ManagedVoiceLeaseSchema>;
export const ManagedVoiceInstallSchema = z
  .object({ ownerId: z.uuid(), lease: ManagedVoiceLeaseSchema })
  .strict();

export const ManagedVoiceCapabilitySchema = z
  .object({
    version: z.literal(1),
    usage: ManagedVoiceUsageSchema.nullable(),
    code: z.enum([
      "ready",
      "VOICE_AUTH_REQUIRED",
      "VOICE_SETUP_REQUIRED",
      "VOICE_UNAVAILABLE",
      "VOICE_QUOTA_EXHAUSTED",
    ]),
  })
  .strict()
  .refine((value) =>
    value.usage === null
      ? value.code !== "ready" && value.code !== "VOICE_QUOTA_EXHAUSTED"
      : value.code === (value.usage.allowed ? "ready" : "VOICE_QUOTA_EXHAUSTED"),
  );
export type ManagedVoiceCapability = z.infer<typeof ManagedVoiceCapabilitySchema>;

/**
 * Furthest ahead a usage deadline may be dated: a ten-minute lease plus two minutes of
 * clock headroom (ADR 0142). A previous service issues 90 seconds, which is also accepted.
 */
export const MANAGED_VOICE_DEADLINE_MS = 600_000 + 120_000;

/** Service deadlines are never extended from a device's predicted daily reset. */
export function isManagedVoiceUsageCurrent(value: ManagedVoiceUsage, now = Date.now()): boolean {
  const expires = Date.parse(value.expiresAt);
  const reset = Date.parse(value.resetAt);
  return (
    expires > now &&
    expires <= now + MANAGED_VOICE_DEADLINE_MS &&
    reset > now &&
    reset <= now + 86_400_000
  );
}

export function managedVoiceUnavailable(
  code:
    | "VOICE_AUTH_REQUIRED"
    | "VOICE_SETUP_REQUIRED"
    | "VOICE_UNAVAILABLE" = "VOICE_AUTH_REQUIRED",
): ManagedVoiceCapability {
  return { version: 1, usage: null, code };
}
