import { z } from "zod";

/** Mirrors the host's initiator kinds; later hosts may add kinds, so readers should tolerate unknowns. */
export const SongRunAuditKindSchema = z.enum([
  "person",
  "schedule",
  "responsibility",
  "handoff",
  "memory",
  "agent",
  "webhook",
]);

const filters = {
  /** True = nobody was watching (schedule, responsibility, handoff, memory, agent, webhook). */
  unattended: z.boolean().optional(),
  botId: z.string().min(1).max(200).optional(),
  kind: SongRunAuditKindSchema.optional(),
  phase: z.enum(["started", "failed"]).optional(),
  since: z.number().optional(),
  until: z.number().optional(),
  /** Pagination cursor: only rows older than this `seq`. */
  beforeSeq: z.number().int().nonnegative().optional(),
};

export const SongRunAuditEntrySchema = z.strictObject({
  seq: z.number().int().nonnegative(),
  runId: z.string(),
  phase: z.enum(["started", "failed"]),
  at: z.number(),
  botId: z.string(),
  initiator: z.strictObject({ kind: SongRunAuditKindSchema, sourceId: z.string().nullable() }),
  action: z.string(),
  secretRequested: z.boolean(),
  detail: z.string().nullable(),
});

/** Owner-only. `export` is itself audited and capped at 5000 rows. */
export const SongRunAuditRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("query"),
    query: z.strictObject({ ...filters, limit: z.number().int().min(1).max(500).optional() }),
  }),
  z.strictObject({
    action: z.literal("export"),
    query: z.strictObject({ ...filters, limit: z.number().int().min(1).max(5000).optional() }),
  }),
  // COMPAT(botRunAuditAsk, ADR-0348): sent only to hosts that advertise the flag.
  z.strictObject({ action: z.literal("ask_models") }),
  z.strictObject({
    action: z.literal("ask"),
    question: z.string().min(1).max(500),
    /** The model the Owner picked from `ask_models`; the host accepts no other. */
    provider: z.string().min(1).max(200),
    model: z.string().min(1).max(500),
    /** The asker's IANA time zone, so "yesterday" is theirs. */
    timeZone: z.string().min(1).max(100).optional(),
  }),
]);

/** The filters a question became: the query filters without the page cursor. */
export const SongRunAuditAnswerFiltersSchema = z.strictObject({
  unattended: filters.unattended,
  botId: filters.botId,
  kind: filters.kind,
  phase: filters.phase,
  since: filters.since,
  until: filters.until,
});

/** The filters a question became. */
export interface SongRunAuditAnswerFilters {
  unattended?: boolean;
  botId?: string;
  kind?: z.infer<typeof SongRunAuditKindSchema>;
  phase?: "started" | "failed";
  since?: number;
  until?: number;
}

export interface SongRunAuditAnswer {
  type: "answer";
  answerable: "yes" | "partly" | "no";
  unanswered: string | null;
  filters: SongRunAuditAnswerFilters;
  botName: string | null;
}

export type SongRunAuditResult =
  | {
      type: "entries";
      entries: z.infer<typeof SongRunAuditEntrySchema>[];
      nextBeforeSeq: number | null;
    }
  | { type: "csv"; csv: string; rows: number }
  | { type: "models"; models: { provider: string; model: string; label: string }[] }
  | SongRunAuditAnswer;

// Typed by name: inferring this union into the session message list exceeds what the compiler can
// serialize (TS7056).
export const SongRunAuditResultSchema: z.ZodType<SongRunAuditResult> = z.discriminatedUnion(
  "type",
  [
    z.strictObject({
      type: z.literal("entries"),
      entries: z.array(SongRunAuditEntrySchema).max(500),
      /** Pass as `beforeSeq` for the next page; null when this was the last page. */
      nextBeforeSeq: z.number().int().nonnegative().nullable(),
    }),
    z.strictObject({
      type: z.literal("csv"),
      csv: z.string(),
      rows: z.number().int().nonnegative(),
    }),
    z.strictObject({
      type: z.literal("models"),
      models: z
        .array(
          z.strictObject({
            provider: z.string().max(200),
            model: z.string().max(500),
            label: z.string().max(500),
          }),
        )
        .max(2000),
    }),
    z.strictObject({
      type: z.literal("answer"),
      answerable: z.enum(["yes", "partly", "no"]),
      /** What the log cannot answer, in the model's words. */
      unanswered: z.string().max(500).nullable(),
      filters: SongRunAuditAnswerFiltersSchema,
      botName: z.string().max(200).nullable(),
    }),
  ],
);

export const SongRunAuditSessionRequestSchema = z.strictObject({
  type: z.literal("song.run-audit.request"),
  requestId: z.string().min(1).max(200),
  request: SongRunAuditRequestSchema,
});

export const SongRunAuditErrorSchema = z.enum([
  "SONG_RUN_AUDIT_DENIED",
  "SONG_RUN_AUDIT_INVALID",
  "SONG_RUN_AUDIT_UNAVAILABLE",
]);

export const SongRunAuditSessionResponseSchema = z.strictObject({
  type: z.literal("song.run-audit.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongRunAuditResultSchema.nullable(),
    error: SongRunAuditErrorSchema.nullable(),
  }),
});

export type SongRunAuditEntry = z.infer<typeof SongRunAuditEntrySchema>;
export type SongRunAuditRequest = z.infer<typeof SongRunAuditRequestSchema>;
