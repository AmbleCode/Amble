import { z } from "zod";

/**
 * ADR-0319: optional Bot working-file checkpoints. A checkpoint is an undo convenience recorded in
 * a shadow git directory outside the project; it is not a sandbox and never touches the project's
 * own `.git`. The host stores settings in its own config; this file is the owner RPC wire.
 */
export const BOT_CHECKPOINT_LIMITS = {
  maxFiles: 50_000,
  maxBytes: 512 * 1024 * 1024,
  listLimit: 50,
  restoreChangeLimit: 500,
  /** One copy a day per Bot; older daily copies are removed. */
  dailyKept: 7,
} as const;

/** Where a checkpoint came from. `before_write` is reserved for hosts that gain a write hook. */
export const BotCheckpointTriggerSchema = z.enum([
  "turn_start",
  "manual",
  "before_restore",
  // COMPAT(botDailyCopies): sent only when the request asked with `includeDaily`.
  "daily",
]);

export const BotCheckpointSummarySchema = z.strictObject({
  id: z.string().min(7).max(64),
  botId: z.string().min(1).max(200),
  createdAt: z.number(),
  trigger: BotCheckpointTriggerSchema,
  files: z.number().int().nonnegative(),
  bytes: z.number().int().nonnegative(),
});

export const BotCheckpointSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  /** Host bounds, reported so the UI can explain a refusal. Not writable. */
  limits: z.strictObject({
    maxFiles: z.number().int().positive(),
    maxBytes: z.number().int().positive(),
  }),
});

const BotId = z.string().min(1).max(200);
const CheckpointId = z.string().min(7).max(64);

export const BotCheckpointsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get_settings") }),
  z.strictObject({ action: z.literal("save_settings"), enabled: z.boolean() }),
  z.strictObject({
    action: z.literal("list"),
    botId: BotId,
    // COMPAT(botDailyCopies): set only for hosts that advertise `botDailyCopies`.
    includeDaily: z.literal(true).optional(),
  }),
  z.strictObject({ action: z.literal("snapshot"), botId: BotId }),
  z.strictObject({
    action: z.literal("show"),
    botId: BotId,
    checkpointId: CheckpointId,
    includeDaily: z.literal(true).optional(),
  }),
  z.strictObject({
    action: z.literal("restore"),
    botId: BotId,
    checkpointId: CheckpointId,
    /** Restoring overwrites working files. The owner must state the intent explicitly. */
    confirm: z.literal(true),
  }),
]);

export const BotCheckpointChangeSchema = z.strictObject({
  path: z.string().max(4096),
  status: z.enum(["added", "modified", "deleted"]),
  bytes: z.number().int().nonnegative(),
});

export const BotCheckpointsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("settings"), settings: BotCheckpointSettingsSchema }),
  z.strictObject({
    type: z.literal("checkpoints"),
    checkpoints: z.array(BotCheckpointSummarySchema).max(BOT_CHECKPOINT_LIMITS.listLimit),
  }),
  z.strictObject({
    type: z.literal("snapshot"),
    created: z.boolean(),
    checkpoint: BotCheckpointSummarySchema.nullable(),
  }),
  z.strictObject({
    type: z.literal("checkpoint"),
    checkpoint: BotCheckpointSummarySchema,
    changes: z.array(BotCheckpointChangeSchema).max(BOT_CHECKPOINT_LIMITS.restoreChangeLimit),
    truncated: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("restored"),
    restored: z.literal(true),
    safetyCheckpointId: z.string().min(7).max(64),
    changedFiles: z.number().int().nonnegative(),
  }),
]);

export const BotCheckpointsErrorSchema = z.enum([
  "SONG_BOT_CHECKPOINTS_DENIED",
  "SONG_BOT_CHECKPOINTS_INVALID",
  "SONG_BOT_CHECKPOINTS_UNAVAILABLE",
  "SONG_BOT_CHECKPOINTS_UNSAFE_ROOT",
  "SONG_BOT_CHECKPOINTS_LIMIT",
  "SONG_BOT_CHECKPOINTS_NOT_FOUND",
]);

export const BotCheckpointsSessionRequestSchema = z.strictObject({
  type: z.literal("song.bot-checkpoints.request"),
  requestId: z.string().min(1).max(200),
  request: BotCheckpointsRequestSchema,
});

export const BotCheckpointsSessionResponseSchema = z.strictObject({
  type: z.literal("song.bot-checkpoints.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotCheckpointsResultSchema.nullable(),
    error: BotCheckpointsErrorSchema.nullable(),
  }),
});

export type BotCheckpointTrigger = z.infer<typeof BotCheckpointTriggerSchema>;
export type BotCheckpointSummary = z.infer<typeof BotCheckpointSummarySchema>;
export type BotCheckpointSettings = z.infer<typeof BotCheckpointSettingsSchema>;
export type BotCheckpointChange = z.infer<typeof BotCheckpointChangeSchema>;
export type BotCheckpointsRequest = z.infer<typeof BotCheckpointsRequestSchema>;
export type BotCheckpointsResult = z.infer<typeof BotCheckpointsResultSchema>;
export type BotCheckpointsError = z.infer<typeof BotCheckpointsErrorSchema>;
