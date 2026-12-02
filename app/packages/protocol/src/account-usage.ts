import { z } from "zod";

const Instant = z.string().datetime({ offset: true });
const Amount = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const periods = {
  ai: "paid-term",
  voice: "utc-day",
  relay: "utc-month",
  "relay-requests": "utc-month",
  video: "utc-month",
  "remote-viewing": "utc-month",
};
export const AccountUsageMeterSchema = z
  .object({
    id: z.enum(["relay", "relay-requests", "video", "voice", "ai", "remote-viewing"]),
    state: z.enum(["available", "not-included", "unavailable"]),
    used: Amount.nullable(),
    limit: Amount.nullable(),
    remaining: Amount.nullable(),
    held: Amount.default(0),
    period: z.enum(["utc-month", "utc-day", "paid-term"]),
    resetAt: Instant.nullable(),
    estimated: z.boolean().default(false),
    lastKnownAt: Instant.optional(),
  })
  .refine(
    (meter) =>
      meter.state !== "available" ||
      (meter.used !== null &&
        meter.limit !== null &&
        meter.limit > 0 &&
        meter.remaining !== null &&
        meter.remaining <= meter.limit &&
        meter.resetAt !== null),
  )
  .refine((meter) => meter.id !== "ai" || meter.state !== "available" || meter.limit === 100)
  .refine((meter) => meter.period === periods[meter.id]);

/** Additive account-service contract; no device grants or peer handshake change. */
export const AccountUsageSchema = z
  .object({
    userId: z.uuid(),
    fetchedAt: Instant,
    // COMPAT(ambleAiRemoved): `ai` is the wire id of the Amble Pro tier (owner decision 2026-11-17).
    // `pro` and `enterprise` are additive spellings new hosts may send. Remove the `ai` alias
    // after 2027-06-30.
    tier: z.enum(["free", "premium", "ai", "pro", "business", "enterprise"]),
    // COMPAT(ambleAiRemoved): the `ai` meter belonged to hosted Amble AI. Older hosts still send
    // five meters, newer hosts send four. Remove the `ai` meter id after 2027-06-30.
    meters: z.array(AccountUsageMeterSchema).min(4).max(5),
    // Separate from the legacy array so older clients still accept its five meters.
    remoteViewing: AccountUsageMeterSchema.refine(
      (meter) =>
        meter.id === "remote-viewing" &&
        meter.limit === 1800 &&
        meter.held === 0 &&
        meter.state !== "not-included",
    ).optional(),
    // Additive (2026-11-18): a paid plan's own monthly remote viewing hours, in seconds. Kept apart
    // from `remoteViewing` because older apps require that key's limit to be exactly 1800 and an
    // unknown key is simply ignored by them.
    remoteViewingMonthly: AccountUsageMeterSchema.refine(
      (meter) =>
        meter.id === "remote-viewing" && meter.held === 0 && meter.state !== "not-included",
    ).optional(),
  })
  .refine((report) =>
    ["relay", "relay-requests", "video", "voice"].every((id) =>
      report.meters.some((meter) => meter.id === id),
    ),
  );
export type AccountUsage = z.infer<typeof AccountUsageSchema>;
export type AccountUsageMeter = z.infer<typeof AccountUsageMeterSchema>;
