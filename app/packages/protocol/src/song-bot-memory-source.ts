/**
 * A Bot's memory from one connected app (ADR-0349). Owner only: the Owner chooses one reviewed,
 * sealed read-only operation, and the host keeps a bounded copy of what it returns.
 */
import { z } from "zod";
import { SongConnectionMonitorSourceSchema } from "./song-connections.js";

export const SONG_BOT_MEMORY_SOURCE_MAX_BYTES = 4096;

const agentId = z.string().min(1).max(200);

export const SongBotMemorySourceRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get"), agentId }),
  /** `source` comes from the connections review (`capture_monitor_source`). */
  z.strictObject({
    action: z.literal("set"),
    agentId,
    source: SongConnectionMonitorSourceSchema,
  }),
  z.strictObject({ action: z.literal("read_now"), agentId }),
  z.strictObject({ action: z.literal("remove"), agentId }),
]);

export const SongBotMemorySourceStatusSchema = z.enum([
  /** Saved, not read yet. */
  "waiting",
  "ok",
  /** The last read failed; an earlier copy may still be held. */
  "failed",
  /** Access, the app or the operation changed. The copy is gone; the Owner chooses again. */
  "needs_review",
  /** Memory is off for the Bot, or the Bot is paused. Nothing is read or delivered. */
  "memory_off",
]);

export const SongBotMemorySourceViewSchema = z.strictObject({
  agentId,
  serverName: z.string().min(1).max(200),
  operationKind: z.enum(["tool", "resource"]),
  operationName: z.string().min(1).max(2048),
  expiresAt: z.number().int().nonnegative(),
  status: SongBotMemorySourceStatusSchema,
  attemptedAt: z.number().int().nonnegative().nullable(),
  copiedAt: z.number().int().nonnegative().nullable(),
  /** True when the Bot would get the copy now: it exists and is under 24 hours old. */
  current: z.boolean(),
  truncated: z.boolean(),
  /** Exactly the copied text. Untrusted: it came from outside the computer. */
  text: z.string().max(SONG_BOT_MEMORY_SOURCE_MAX_BYTES).nullable(),
});

export interface SongBotMemorySourceView {
  agentId: string;
  serverName: string;
  operationKind: "tool" | "resource";
  operationName: string;
  expiresAt: number;
  status: z.infer<typeof SongBotMemorySourceStatusSchema>;
  attemptedAt: number | null;
  copiedAt: number | null;
  current: boolean;
  truncated: boolean;
  text: string | null;
}

export interface SongBotMemorySourceResult {
  type: "source";
  source: SongBotMemorySourceView | null;
}

// Typed by name: inferring this into the session message list exceeds what the compiler can
// serialize (TS7056).
export const SongBotMemorySourceResultSchema: z.ZodType<SongBotMemorySourceResult> = z.strictObject(
  {
    type: z.literal("source"),
    source: SongBotMemorySourceViewSchema.nullable(),
  },
);

export const SongBotMemorySourceSessionRequestSchema = z.strictObject({
  type: z.literal("song.bot-memory-source.request"),
  requestId: z.string().min(1).max(200),
  request: SongBotMemorySourceRequestSchema,
});

export const SongBotMemorySourceErrorSchema = z.enum([
  "SONG_MEMORY_SOURCE_DENIED",
  "SONG_MEMORY_SOURCE_INVALID",
  /** The operation is not read-only, or access to it changed since it was reviewed. */
  "SONG_MEMORY_SOURCE_NOT_ELIGIBLE",
  "SONG_MEMORY_SOURCE_LIMIT",
  "SONG_MEMORY_SOURCE_UNAVAILABLE",
]);

export const SongBotMemorySourceSessionResponseSchema = z.strictObject({
  type: z.literal("song.bot-memory-source.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongBotMemorySourceResultSchema.nullable(),
    error: SongBotMemorySourceErrorSchema.nullable(),
  }),
});

export type SongBotMemorySourceRequest = z.infer<typeof SongBotMemorySourceRequestSchema>;
export type SongBotMemorySourceStatus = z.infer<typeof SongBotMemorySourceStatusSchema>;
export type SongBotMemorySourceError = z.infer<typeof SongBotMemorySourceErrorSchema>;
