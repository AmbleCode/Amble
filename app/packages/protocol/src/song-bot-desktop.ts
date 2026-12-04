import { z } from "zod";

// COMPAT(botCloudDesktop): additive wire shapes for a bot's cloud desktop. Hosts advertise
// server_info.features.botCloudDesktop only when a real desktop runtime is configured; older
// peers never send or receive these. No endpoint, token or provider detail crosses the wire:
// the takeover URL is short-lived and bot-scoped.
const Id = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9_.:-]+$/);

export const SongBotDesktopReasonSchema = z.enum([
  "NO_ENTITLEMENT",
  "WEB_ACCESS_OFF",
  "NO_CAPACITY",
  "NO_RUNTIME",
  "REVOKED",
  "BACKEND_ERROR",
]);
export type SongBotDesktopReason = z.infer<typeof SongBotDesktopReasonSchema>;

export const SongBotDesktopRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("ensure"), botId: Id }),
  z.strictObject({ action: z.literal("status"), botId: Id }),
  z.strictObject({ action: z.literal("open"), botId: Id }),
  z.strictObject({ action: z.literal("preview"), botId: Id }),
  z.strictObject({ action: z.literal("stop"), botId: Id }),
]);
export type SongBotDesktopRequest = z.infer<typeof SongBotDesktopRequestSchema>;

export const SongBotDesktopStatusSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("unavailable"),
    reason: SongBotDesktopReasonSchema,
    detail: z.string().max(200).optional(),
  }),
  z.strictObject({ state: z.literal("starting") }),
  z.strictObject({ state: z.literal("running"), sessionId: z.string().min(1).max(160) }),
]);
export type SongBotDesktopStatus = z.infer<typeof SongBotDesktopStatusSchema>;

// The `open` result has two outcomes (a URL when it succeeded, a reason when it did not) that
// share `kind: "open"`. A discriminated union cannot hold two branches with the same discriminator
// and threw "Duplicate discriminator value" inside parse, so a valid response was neither accepted
// nor rejected. A plain union keeps each outcome's own strict shape, which is also what 0.2.3
// validates against.
export const SongBotDesktopResultSchema = z.union([
  z.strictObject({ kind: z.literal("status"), status: SongBotDesktopStatusSchema }),
  z.strictObject({
    kind: z.literal("open"),
    ok: z.literal(true),
    url: z.string().url().max(2048),
    expiresAtMs: z.number().int().nonnegative(),
  }),
  z.strictObject({
    kind: z.literal("open"),
    ok: z.literal(false),
    reason: z.union([SongBotDesktopReasonSchema, z.literal("NOT_RUNNING")]),
  }),
  z.strictObject({
    kind: z.literal("preview"),
    frame: z
      .strictObject({
        dataBase64: z.string().min(1).max(6_000_000),
        mimeType: z.literal("image/png"),
      })
      .nullable(),
  }),
]);
export type SongBotDesktopResult = z.infer<typeof SongBotDesktopResultSchema>;

export const SongBotDesktopCallRequestSchema = z.strictObject({
  type: z.literal("song.bot-desktop.request"),
  requestId: Id,
  request: SongBotDesktopRequestSchema,
});
export const SongBotDesktopCallResponseSchema = z.strictObject({
  type: z.literal("song.bot-desktop.response"),
  payload: z.strictObject({
    requestId: Id,
    result: SongBotDesktopResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
