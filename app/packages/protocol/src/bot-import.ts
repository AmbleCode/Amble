import { z } from "zod";

/**
 * ADR-0319: preview an imported Bot package. The JSON text is parsed into a paused draft. Preview
 * creates nothing: creating the Bot, enabling a schedule, installing a skill or granting a
 * connection stay with their existing owners and approvals.
 */
export const BOT_IMPORT_MAX_BYTES = 400 * 1024;

const Name = z.string().min(1).max(160);
const Provider = z.string().min(1).max(120);
const BotImportScheduleSchema = z.strictObject({
  name: Name,
  cron: z.string().min(1).max(200),
  timezone: z.string().min(1).max(100).optional(),
  /** Accepted for round-tripping an exported package; the draft always disables it. */
  enabled: z.boolean().optional(),
});
/** Portable look fields from `Dot.avatar`; images and URLs stay on the exporting device. */
const BotImportLookSchema = z.strictObject({
  avatarEmoji: z.string().min(1).max(100).optional(),
  avatarColor: z.string().min(1).max(100).optional(),
});
export type BotImportLook = z.infer<typeof BotImportLookSchema>;

/** The package format is strict: unknown keys are rejected rather than guessed at. */
const BotImportPackageV1Schema = z.strictObject({
  schema: z.literal("amble.bot-package/1"),
  bot: z.strictObject({
    name: Name,
    instructions: z.string().max(16_000).optional(),
    identity: z.string().max(2_000).optional(),
    mascot: z.string().min(1).max(200).optional(),
    look: BotImportLookSchema.optional(),
  }),
  schedules: z.array(BotImportScheduleSchema).max(32).optional(),
  skills: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(100),
        content: z
          .string()
          .max(128 * 1024)
          .optional(),
      }),
    )
    .max(32)
    .optional(),
  connections: z
    .array(
      z.strictObject({
        provider: Provider,
        name: z.string().min(1).max(160).optional(),
      }),
    )
    .max(32)
    .optional(),
  files: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        content: z
          .string()
          .max(128 * 1024)
          .optional(),
        encoding: z.enum(["utf8", "base64"]).optional(),
      }),
    )
    .max(200)
    .optional(),
});

const BotImportToolSettingsSchema = z.strictObject({
  policy: z
    .strictObject({
      research: z.boolean(),
      memory: z.boolean(),
      connectedApps: z.boolean(),
      learning: z.boolean(),
    })
    .optional(),
  connections: z
    .array(
      z.strictObject({
        provider: Provider,
        name: z.string().min(1).max(160).optional(),
      }),
    )
    .max(32)
    .optional(),
});
export type BotImportToolSettings = z.infer<typeof BotImportToolSettingsSchema>;

const BotImportPackageV2Schema = z.strictObject({
  schema: z.literal("amble.bot-package/2"),
  bot: z.strictObject({
    name: Name,
    instructions: z.string().max(16_000).optional(),
    identity: z.string().max(2_000).optional(),
    mascot: z.string().min(1).max(200).optional(),
    look: BotImportLookSchema.optional(),
  }),
  schedules: z.array(BotImportScheduleSchema).max(32).optional(),
  team: z
    .array(
      z.strictObject({
        project: Name,
        bots: z.array(Name).max(64),
      }),
    )
    .max(32)
    .optional(),
  skills: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(100),
        content: z
          .string()
          .max(64 * 1024)
          .optional(),
      }),
    )
    .max(32)
    .optional(),
  toolSettings: BotImportToolSettingsSchema.optional(),
  memory: z
    .array(
      z.strictObject({
        title: Name,
        text: z.string().max(4000),
      }),
    )
    .max(128)
    .optional(),
});
export const BotImportPackageSchema = z.discriminatedUnion("schema", [
  BotImportPackageV1Schema,
  BotImportPackageV2Schema,
]);

export const BotImportExcludedSchema = z.strictObject({
  name: z.string().min(1).max(1024),
  reason: z.literal("credential_looking_filename"),
});

export const BotImportDraftSchema = z.strictObject({
  name: z.string().min(1).max(160),
  instructions: z.string().max(16_000),
  schedules: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(160),
        cron: z.string().min(1).max(200),
        timezone: z.string().min(1).max(100).nullable(),
        enabled: z.literal(false),
      }),
    )
    .max(32),
  skills: z
    .array(
      z.strictObject({
        name: z.string().min(1).max(100),
        status: z.literal("pending_review"),
      }),
    )
    .max(32),
  connections: z
    .array(
      z.strictObject({
        provider: z.string().min(1).max(120),
        name: z.string().min(1).max(160).nullable(),
      }),
    )
    .max(32),
  files: z.array(z.string().min(1).max(1024)).max(200),
  excluded: z.array(BotImportExcludedSchema).max(200),
  team: z
    .array(z.object({ project: Name, bots: z.array(Name).max(64) }))
    .max(32)
    .optional(),
  memory: z
    .array(z.object({ title: Name, text: z.string().max(4000) }))
    .max(128)
    .optional(),
  look: z.object(BotImportLookSchema.shape).optional(),
  // The package format above is strict; what the host sends back must accept newer keys.
  toolSettings: z
    .object({
      policy: z.object(BotImportToolSettingsSchema.shape.policy.unwrap().shape).optional(),
      connections: z
        .array(z.object({ provider: Provider, name: z.string().min(1).max(160).optional() }))
        .max(32)
        .optional(),
    })
    .optional(),
});

export const BotImportRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("preview"),
    /** Raw package text. The host bounds the UTF-8 byte length before parsing. */
    json: z.string(),
    packageName: z.string().min(1).max(200).optional(),
  }),
]);

export const BotImportResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("draft"), draft: BotImportDraftSchema }),
]);

export const BotImportErrorSchema = z.enum([
  "BOT_IMPORT_DENIED",
  "BOT_IMPORT_INVALID",
  "BOT_IMPORT_LIMIT",
  "BOT_IMPORT_UNAVAILABLE",
]);

export const BotImportSessionRequestSchema = z.strictObject({
  type: z.literal("bot.bot-import.request"),
  requestId: z.string().min(1).max(200),
  request: BotImportRequestSchema,
});

export const BotImportSessionResponseSchema = z.strictObject({
  type: z.literal("bot.bot-import.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotImportResultSchema.nullable(),
    error: BotImportErrorSchema.nullable(),
  }),
});

export type BotImportPackage = z.infer<typeof BotImportPackageSchema>;
export type BotImportDraft = z.infer<typeof BotImportDraftSchema>;
export type BotImportRequest = z.infer<typeof BotImportRequestSchema>;
export type BotImportResult = z.infer<typeof BotImportResultSchema>;
