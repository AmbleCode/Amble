import { z } from "zod";

// COMPAT(songTracking, ADR-0179): the Owner's page Trackings for a Bot. Optional and Owner-only.
// A host without the feature advertises no flag and receives no request; a client without it never
// sends one. No Tracking field carries a password, cookie or token: a sign-in is done by the Owner
// in the Bot's own browser, never through this message.

export const BOT_TRACKING_MAX_PER_BOT = 10;
export const BOT_TRACKING_MAX_TOTAL = 20;
/** The same floor as Bot schedules (Stage 5). The Owner chooses the interval; none is preselected. */
export const BOT_TRACKING_MIN_INTERVAL_MINUTES = 15;
export const BOT_TRACKING_MAX_INTERVAL_MINUTES = 10080;
export const BOT_TRACKING_MAX_URL = 2048;
export const BOT_TRACKING_MAX_TITLE = 120;
export const BOT_TRACKING_MAX_CONTAINS = 300;
export const BOT_TRACKING_SUMMARY_MAX = 600;

export const BotTrackingIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/);
const botId = z.string().min(1).max(200);

export const BotTrackingConditionSchema = z.discriminatedUnion("kind", [
  /** Tell me when the page text changes (relative times such as "3 minutes ago" are ignored). */
  z.strictObject({ kind: z.literal("change") }),
  /** Tell me when the page text contains this text (spacing and case are ignored). */
  z.strictObject({
    kind: z.literal("contains"),
    text: z.string().trim().min(1).max(BOT_TRACKING_MAX_CONTAINS),
  }),
  /** Tell me when a price on the page (for example $9.99 or USD 9.99) is below this amount. */
  z.strictObject({ kind: z.literal("price"), below: z.number().positive().max(1_000_000_000) }),
]);

export const BotTrackingInputSchema = z.strictObject({
  botId,
  title: z.string().trim().min(1).max(BOT_TRACKING_MAX_TITLE),
  url: z.string().min(1).max(BOT_TRACKING_MAX_URL),
  condition: BotTrackingConditionSchema,
  intervalMinutes: z
    .number()
    .int()
    .min(BOT_TRACKING_MIN_INTERVAL_MINUTES)
    .max(BOT_TRACKING_MAX_INTERVAL_MINUTES),
});

export const BOT_TRACKING_OUTCOMES = [
  "baseline",
  "unchanged",
  "quiet",
  "matched",
  "still_matched",
  "not_matched",
  "needs_sign_in",
  "failed",
] as const;
export const BotTrackingOutcomeSchema = z.enum(BOT_TRACKING_OUTCOMES);
export const BotTrackingRouteSchema = z.enum(["public", "connection", "browser"]);

export const BotTrackingResultSchema = z.strictObject({
  at: z.number().int().safe().nonnegative(),
  outcome: BotTrackingOutcomeSchema,
  /** How the page was read. Null when nothing could read it. */
  route: BotTrackingRouteSchema.nullable(),
  /** A diagnostic code for needs_sign_in and failed outcomes; null otherwise. */
  code: z.string().max(80).nullable(),
  /** What changed or what matched: bounded, credential-shaped text masked. Never the whole page. */
  summary: z.string().max(BOT_TRACKING_SUMMARY_MAX),
  /** True when this check told the Owner (a note in the Bot's chat). */
  notified: z.boolean(),
  /** True when the page was longer than the reader's bound and was cut before comparing. */
  truncated: z.boolean(),
});

export const BotTrackingSchema = z.strictObject({
  id: BotTrackingIdSchema,
  botId,
  title: z.string().max(BOT_TRACKING_MAX_TITLE),
  url: z.string().max(BOT_TRACKING_MAX_URL),
  condition: BotTrackingConditionSchema,
  intervalMinutes: z.number().int().safe().positive(),
  /** New Trackings are paused: nothing runs until the Owner resumes. */
  status: z.enum(["paused", "active"]),
  createdAt: z.number().int().safe().nonnegative(),
  nextCheckAt: z.number().int().safe().nonnegative().nullable(),
  checks: z.number().int().safe().nonnegative(),
  failures: z.number().int().safe().nonnegative(),
  /** True from a needs_sign_in result until a check reads the page again. Scheduled checks stop meanwhile. */
  needsSignIn: z.boolean(),
  /** True while a check is running now. */
  checking: z.boolean(),
  lastResult: BotTrackingResultSchema.nullable(),
});

export const BotTrackingRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), botId: botId.optional() }),
  z.strictObject({ action: z.literal("create"), tracking: BotTrackingInputSchema }),
  z.strictObject({
    action: z.literal("set_status"),
    id: BotTrackingIdSchema,
    status: z.enum(["paused", "active"]),
  }),
  z.strictObject({ action: z.literal("check"), id: BotTrackingIdSchema }),
  z.strictObject({ action: z.literal("remove"), id: BotTrackingIdSchema }),
  /** Ask for the Bot's browser to be handed to the Owner so they can sign in themselves. */
  z.strictObject({ action: z.literal("request_sign_in"), id: BotTrackingIdSchema }),
]);

export const BotTrackingResultsSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("list"),
    trackings: z.array(BotTrackingSchema).max(BOT_TRACKING_MAX_TOTAL),
  }),
  z.strictObject({ type: z.literal("tracking"), tracking: BotTrackingSchema }),
  z.strictObject({ type: z.literal("removed"), id: BotTrackingIdSchema }),
  z.strictObject({
    type: z.literal("sign_in"),
    id: BotTrackingIdSchema,
    /** requested: a help request is waiting in the Bot's browser view. unavailable: no browser access to hand over. */
    status: z.enum(["requested", "unavailable"]),
  }),
]);

export const BOT_TRACKING_ERRORS = [
  "SONG_TRACKING_DENIED",
  "SONG_TRACKING_INVALID",
  "SONG_TRACKING_LIMIT",
  "SONG_TRACKING_NOT_FOUND",
  "SONG_TRACKING_BUSY",
  "SONG_TRACKING_UNAVAILABLE",
] as const;
export const BotTrackingErrorSchema = z.enum(BOT_TRACKING_ERRORS);

export type BotTracking = z.infer<typeof BotTrackingSchema>;
export type BotTrackingInput = z.infer<typeof BotTrackingInputSchema>;
export type BotTrackingCondition = z.infer<typeof BotTrackingConditionSchema>;
export type BotTrackingOutcome = z.infer<typeof BotTrackingOutcomeSchema>;
export type BotTrackingRoute = z.infer<typeof BotTrackingRouteSchema>;
export type BotTrackingCheckResult = z.infer<typeof BotTrackingResultSchema>;
export type BotTrackingRequest = z.infer<typeof BotTrackingRequestSchema>;
export type BotTrackingResult = z.infer<typeof BotTrackingResultsSchema>;
export type BotTrackingError = z.infer<typeof BotTrackingErrorSchema>;

export const BotTrackingSessionRequestSchema = z.strictObject({
  type: z.literal("song.tracking.request"),
  requestId: z.string().min(1).max(200),
  request: BotTrackingRequestSchema,
});
export const BotTrackingSessionResponseSchema = z.strictObject({
  type: z.literal("song.tracking.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotTrackingResultsSchema.nullable(),
    error: BotTrackingErrorSchema.nullable(),
  }),
});
