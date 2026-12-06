import { z } from "zod";

// COMPAT(songRunReflection): additive wire shapes for the owner's end-of-run reflection setting.
// Hosts advertise server_info.features.songRunReflection only while the reflection service is
// mounted; older hosts never receive these frames and older clients never send them. Remove the
// gate after 2027-11-05 once the supported host floor has the setting.

/** Owner-tunable bounds. Every field is optional on write; the host fills the rest from defaults. */
export const BotRunReflectionThresholdsSchema = z.strictObject({
  /** Fewest tool calls a run needs before it can be reflected on. */
  minToolCalls: z.number().int().min(1).max(1000),
  /** A run is complex enough with this many distinct tools... */
  minDistinctTools: z.number().int().min(1).max(50),
  /** ...or when it ran at least this long (milliseconds). */
  minDurationMs: z.number().int().min(1_000).max(86_400_000),
  maxPerBotPerDay: z.number().int().min(1).max(50),
  maxPerDayTotal: z.number().int().min(1).max(200),
  /** Never below the Chords schedule guard's 15-minute floor. */
  minGapBetweenBotMs: z.number().int().min(900_000).max(604_800_000),
});
export type BotRunReflectionThresholds = z.infer<typeof BotRunReflectionThresholdsSchema>;

export const BotRunReflectionRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get") }),
  z.strictObject({
    action: z.literal("set"),
    enabled: z.boolean().optional(),
    thresholds: BotRunReflectionThresholdsSchema.partial().optional(),
    /** Forget saved thresholds and use the host defaults again. Applied before `thresholds`. */
    resetThresholds: z.literal(true).optional(),
  }),
]);
export type BotRunReflectionRequest = z.infer<typeof BotRunReflectionRequestSchema>;

export const BotRunReflectionResultSchema = z.strictObject({
  /** Default false. Reflection is off until the owner turns it on. */
  enabled: z.boolean(),
  /** The values the host is using now (saved choices merged over defaults). */
  thresholds: BotRunReflectionThresholdsSchema,
  defaults: BotRunReflectionThresholdsSchema,
});
export type BotRunReflectionResult = z.infer<typeof BotRunReflectionResultSchema>;

const Id = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const BotRunReflectionCallRequestSchema = z.strictObject({
  type: z.literal("song.run-reflection.request"),
  requestId: Id,
  request: BotRunReflectionRequestSchema,
});

export const BotRunReflectionCallResponseSchema = z.strictObject({
  type: z.literal("song.run-reflection.response"),
  payload: z.strictObject({
    requestId: Id,
    result: BotRunReflectionResultSchema.nullable(),
    /** `SONG_RUN_REFLECTION_DENIED | _INVALID | _UNAVAILABLE`. */
    error: z.string().max(160).nullable(),
  }),
});
