import { z } from "zod";
import { SongConnectionMonitorSourceSchema } from "./song-connections.js";
import { ScheduleRunOnSchema } from "./schedule/types.js";

export const SongResponsibilitySourceCeilingSchema = z
  .array(SongConnectionMonitorSourceSchema)
  .max(32);

const id = z.string().min(1).max(160);
const revision = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const SongResponsibilityRequestIdSchema = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const SongResponsibilityTargetSchema = z.strictObject({
  dotId: id,
  serverId: id,
  workspaceId: id,
  agentId: z.guid(),
});
export const SongResponsibilityBudgetSchema = z.strictObject({
  maxWakes: z.number().int().min(1).max(10000),
  expiresAt: z.iso.datetime({ offset: true }),
});
/** Finite snapshot comparison, using the existing original-agent scheduler. */
export const SongResponsibilitySourceRuleSchema = z
  .strictObject({
    mode: z.literal("scheduled-source-change"),
    comparisonVersion: z.literal(1),
    everyMs: z.number().int().min(60_000).max(604_800_000),
    maxUnchangedEveryMs: z.number().int().min(60_000).max(604_800_000),
    maxCheckMs: z.number().int().min(1_000).max(120_000),
  })
  .refine((rule) => rule.maxUnchangedEveryMs >= rule.everyMs);
export const SongResponsibilityCoverageSchema = z.strictObject({
  complete: z.boolean(),
  checkedAt: z.iso.datetime({ offset: true }),
  cursor: z.string().max(2000).nullable(),
  evidence: z.array(z.string().min(1).max(1000)).max(16),
});
export const SongResponsibilityReportSchema = z.strictObject({
  kind: z.enum(["quiet", "meaningful", "needs_input", "final", "unavailable", "unknown"]),
  summary: z.string().min(1).max(4000),
  progress: z.string().max(4000),
  coverage: SongResponsibilityCoverageSchema.nullable(),
});
export const SongResponsibilityWakeSchema = z.strictObject({
  id,
  revision,
  scheduleId: id,
  runId: id.nullable(),
  phase: z.enum(["prepared", "scheduled", "admitted", "settled", "unknown"]),
});
export const SongResponsibilitySchema = z.strictObject({
  id,
  target: SongResponsibilityTargetSchema,
  provider: id,
  model: id.nullable(),
  /** COMPAT(botRunTarget): optional; absent is this computer. */
  runOn: ScheduleRunOnSchema.optional(),
  name: z.string().trim().min(1).max(160),
  objective: z.string().trim().min(1).max(4000),
  updateCriteria: z.string().trim().min(1).max(2000),
  sourceCeiling: SongResponsibilitySourceCeilingSchema,
  sourceRule: SongResponsibilitySourceRuleSchema.optional(),
  revision: revision.min(1),
  status: z.enum([
    "waiting",
    "working",
    "paused",
    "blocked",
    "complete",
    "unavailable",
    "recovery_required",
  ]),
  desiredState: z.enum(["active", "paused", "complete"]),
  nextWakeAt: z.iso.datetime({ offset: true }).nullable(),
  scheduleId: id.nullable(),
  activeWake: SongResponsibilityWakeSchema.nullable(),
  progress: z.string().max(4000),
  lastSuccessfulCoverage: SongResponsibilityCoverageSchema.nullable(),
  lastReport: SongResponsibilityReportSchema.nullable(),
  lastMeaningfulDigest: digest.nullable(),
  budget: SongResponsibilityBudgetSchema,
  wakesUsed: revision,
  cleanup: z.enum(["none", "stopping", "stopped", "not_current", "failed"]),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const SongResponsibilityControlDiagnosticSchema = z.enum([
  "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
]);
/** Current owner control metadata; never a substitute for a private responsibility record. */
export const SongResponsibilityControlSchema = SongResponsibilitySchema.pick({
  id: true,
  target: true,
  revision: true,
  status: true,
  desiredState: true,
}).extend({ code: SongResponsibilityControlDiagnosticSchema.nullable() });
const mutation = { requestId: SongResponsibilityRequestIdSchema };
const existing = { ...mutation, id, expectedRevision: revision.min(1) };
export const SongResponsibilityCreateRequestSchema = z.strictObject({
  action: z.literal("create"),
  ...mutation,
  target: SongResponsibilityTargetSchema,
  expectedProvider: id,
  expectedModel: id.nullable(),
  // COMPAT(botRunTarget): optional; absent is this computer.
  runOn: ScheduleRunOnSchema.optional(),
  name: z.string().trim().min(1).max(160),
  objective: z.string().trim().min(1).max(4000),
  updateCriteria: z.string().trim().min(1).max(2000),
  sourceCeiling: SongResponsibilitySourceCeilingSchema,
  sourceRule: SongResponsibilitySourceRuleSchema.optional(),
  nextWakeAt: z.iso.datetime({ offset: true }),
  budget: SongResponsibilityBudgetSchema,
});
export const SongResponsibilitiesRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("snapshot"),
    target: SongResponsibilityTargetSchema,
    recordId: id.optional(),
  }),
  z.strictObject({ action: z.literal("control_snapshot"), target: SongResponsibilityTargetSchema }),
  z.strictObject({
    action: z.literal("recover"),
    target: SongResponsibilityTargetSchema,
    ...mutation,
    expectedDigest: digest,
  }),
  SongResponsibilityCreateRequestSchema,
  z.strictObject({ action: z.literal("pause"), ...existing }),
  z.strictObject({ action: z.literal("complete"), ...existing }),
  z.strictObject({
    action: z.literal("edit"),
    ...existing,
    expectedProvider: id,
    expectedModel: id.nullable(),
    // COMPAT(botRunTarget): optional; `{type:"local"}` clears a Cloud target.
    runOn: ScheduleRunOnSchema.optional(),
    name: z.string().trim().min(1).max(160),
    objective: z.string().trim().min(1).max(4000),
    updateCriteria: z.string().trim().min(1).max(2000),
    sourceCeiling: SongResponsibilitySourceCeilingSchema,
    sourceRule: SongResponsibilitySourceRuleSchema.optional(),
    budget: SongResponsibilityBudgetSchema,
    nextWakeAt: z.iso.datetime({ offset: true }).optional(),
  }),
  z.strictObject({
    action: z.literal("resume"),
    ...existing,
    nextWakeAt: z.iso.datetime({ offset: true }),
  }),
  z.strictObject({
    action: z.literal("schedule_wake"),
    ...existing,
    nextWakeAt: z.iso.datetime({ offset: true }),
  }),
]);
export const SongResponsibilityControlReceiptSchema = z.strictObject({
  type: z.literal("control_receipt"),
  requestId: SongResponsibilityRequestIdSchema,
  digest,
  status: z.enum(["prepared", "committed"]),
  /** Current control state, which may be newer than this immutable request receipt. */
  control: SongResponsibilityControlSchema,
  nextRequestId: SongResponsibilityRequestIdSchema,
});
export const SongResponsibilitiesResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("controls"),
    controls: z.array(SongResponsibilityControlSchema).max(128),
    nextRequestId: SongResponsibilityRequestIdSchema,
  }),
  SongResponsibilityControlReceiptSchema,
  z.strictObject({
    type: z.literal("snapshot"),
    records: z.array(SongResponsibilitySchema).max(128),
    nextRequestId: SongResponsibilityRequestIdSchema,
  }),
  z.strictObject({
    type: z.literal("responsibility"),
    record: SongResponsibilitySchema,
    nextRequestId: SongResponsibilityRequestIdSchema,
  }),
  z.strictObject({
    type: z.literal("recovery"),
    status: z.enum(["not_found", "prepared", "committed", "retired"]),
    record: SongResponsibilitySchema.nullable(),
    nextRequestId: SongResponsibilityRequestIdSchema,
  }),
]);
export type SongResponsibilityTarget = z.infer<typeof SongResponsibilityTargetSchema>;
export type SongResponsibilitySourceRule = z.infer<typeof SongResponsibilitySourceRuleSchema>;
export type SongResponsibility = z.infer<typeof SongResponsibilitySchema>;
export type SongResponsibilityCreateRequest = z.infer<typeof SongResponsibilityCreateRequestSchema>;
export type SongResponsibilityControl = z.infer<typeof SongResponsibilityControlSchema>;
export type SongResponsibilityControlDiagnostic = z.infer<
  typeof SongResponsibilityControlDiagnosticSchema
>;
export type SongResponsibilityControlReceipt = z.infer<
  typeof SongResponsibilityControlReceiptSchema
>;
export type SongResponsibilityReport = z.infer<typeof SongResponsibilityReportSchema>;
export type SongResponsibilitiesRequest = z.infer<typeof SongResponsibilitiesRequestSchema>;
export type SongResponsibilitiesResult = z.infer<typeof SongResponsibilitiesResultSchema>;

/** Deterministic bytes for a client WebCrypto SHA-256 and the host's immutable request digest. */
export function canonicalSongResponsibilityRequest(request: SongResponsibilitiesRequest): string {
  function sort(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sort);
    if (value !== null && typeof value === "object") {
      const object = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(object)
          .sort()
          .map((key) => [key, sort(object[key])]),
      );
    }
    return value;
  }
  return JSON.stringify(sort(SongResponsibilitiesRequestSchema.parse(request)));
}

export const SongResponsibilitiesSessionRequestSchema = z.strictObject({
  type: z.literal("song.responsibilities.request"),
  requestId: z.string().min(1).max(160),
  request: SongResponsibilitiesRequestSchema,
});
export const SongResponsibilitiesSessionResponseSchema = z.strictObject({
  type: z.literal("song.responsibilities.response"),
  payload: z.strictObject({
    requestId: z.string(),
    result: SongResponsibilitiesResultSchema.nullable(),
    error: z.string().nullable(),
  }),
});
