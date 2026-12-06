import { z } from "zod";
import { BotConnectionMonitorSourceSchema } from "./bot-connections.js";
import { ScheduleRunOnSchema } from "./schedule/types.js";

export const BotResponsibilitySourceCeilingSchema = z
  .array(BotConnectionMonitorSourceSchema)
  .max(32);

const id = z.string().min(1).max(160);
const revision = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const BotResponsibilityRequestIdSchema = z.string().regex(/^[1-9][0-9]{0,14}$/);
export const BotResponsibilityTargetSchema = z.strictObject({
  dotId: id,
  serverId: id,
  workspaceId: id,
  agentId: z.guid(),
});
export const BotResponsibilityBudgetSchema = z.strictObject({
  maxWakes: z.number().int().min(1).max(10000),
  expiresAt: z.iso.datetime({ offset: true }),
});
/** Finite snapshot comparison, using the existing original-agent scheduler. */
export const BotResponsibilitySourceRuleSchema = z
  .strictObject({
    mode: z.literal("scheduled-source-change"),
    comparisonVersion: z.literal(1),
    everyMs: z.number().int().min(60_000).max(604_800_000),
    maxUnchangedEveryMs: z.number().int().min(60_000).max(604_800_000),
    maxCheckMs: z.number().int().min(1_000).max(120_000),
  })
  .refine((rule) => rule.maxUnchangedEveryMs >= rule.everyMs);
export const BotResponsibilityCoverageSchema = z.strictObject({
  complete: z.boolean(),
  checkedAt: z.iso.datetime({ offset: true }),
  cursor: z.string().max(2000).nullable(),
  evidence: z.array(z.string().min(1).max(1000)).max(16),
});
export const BotResponsibilityReportSchema = z.strictObject({
  kind: z.enum(["quiet", "meaningful", "needs_input", "final", "unavailable", "unknown"]),
  summary: z.string().min(1).max(4000),
  progress: z.string().max(4000),
  coverage: BotResponsibilityCoverageSchema.nullable(),
});
export const BotResponsibilityWakeSchema = z.strictObject({
  id,
  revision,
  scheduleId: id,
  runId: id.nullable(),
  phase: z.enum(["prepared", "scheduled", "admitted", "settled", "unknown"]),
});
export const BotResponsibilitySchema = z.strictObject({
  id,
  target: BotResponsibilityTargetSchema,
  provider: id,
  model: id.nullable(),
  /** COMPAT(botRunTarget): optional; absent is this computer. */
  runOn: ScheduleRunOnSchema.optional(),
  name: z.string().trim().min(1).max(160),
  objective: z.string().trim().min(1).max(4000),
  updateCriteria: z.string().trim().min(1).max(2000),
  sourceCeiling: BotResponsibilitySourceCeilingSchema,
  sourceRule: BotResponsibilitySourceRuleSchema.optional(),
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
  activeWake: BotResponsibilityWakeSchema.nullable(),
  progress: z.string().max(4000),
  lastSuccessfulCoverage: BotResponsibilityCoverageSchema.nullable(),
  lastReport: BotResponsibilityReportSchema.nullable(),
  lastMeaningfulDigest: digest.nullable(),
  budget: BotResponsibilityBudgetSchema,
  wakesUsed: revision,
  cleanup: z.enum(["none", "stopping", "stopped", "not_current", "failed"]),
  updatedAt: z.iso.datetime({ offset: true }),
});
export const BotResponsibilityControlDiagnosticSchema = z.enum([
  "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
]);
/** Current owner control metadata; never a substitute for a private responsibility record. */
export const BotResponsibilityControlSchema = BotResponsibilitySchema.pick({
  id: true,
  target: true,
  revision: true,
  status: true,
  desiredState: true,
}).extend({ code: BotResponsibilityControlDiagnosticSchema.nullable() });
const mutation = { requestId: BotResponsibilityRequestIdSchema };
const existing = { ...mutation, id, expectedRevision: revision.min(1) };
export const BotResponsibilityCreateRequestSchema = z.strictObject({
  action: z.literal("create"),
  ...mutation,
  target: BotResponsibilityTargetSchema,
  expectedProvider: id,
  expectedModel: id.nullable(),
  // COMPAT(botRunTarget): optional; absent is this computer.
  runOn: ScheduleRunOnSchema.optional(),
  name: z.string().trim().min(1).max(160),
  objective: z.string().trim().min(1).max(4000),
  updateCriteria: z.string().trim().min(1).max(2000),
  sourceCeiling: BotResponsibilitySourceCeilingSchema,
  sourceRule: BotResponsibilitySourceRuleSchema.optional(),
  nextWakeAt: z.iso.datetime({ offset: true }),
  budget: BotResponsibilityBudgetSchema,
});
export const BotResponsibilitiesRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("snapshot"),
    target: BotResponsibilityTargetSchema,
    recordId: id.optional(),
  }),
  z.strictObject({ action: z.literal("control_snapshot"), target: BotResponsibilityTargetSchema }),
  z.strictObject({
    action: z.literal("recover"),
    target: BotResponsibilityTargetSchema,
    ...mutation,
    expectedDigest: digest,
  }),
  BotResponsibilityCreateRequestSchema,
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
    sourceCeiling: BotResponsibilitySourceCeilingSchema,
    sourceRule: BotResponsibilitySourceRuleSchema.optional(),
    budget: BotResponsibilityBudgetSchema,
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
export const BotResponsibilityControlReceiptSchema = z.strictObject({
  type: z.literal("control_receipt"),
  requestId: BotResponsibilityRequestIdSchema,
  digest,
  status: z.enum(["prepared", "committed"]),
  /** Current control state, which may be newer than this immutable request receipt. */
  control: BotResponsibilityControlSchema,
  nextRequestId: BotResponsibilityRequestIdSchema,
});
export const BotResponsibilitiesResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("controls"),
    controls: z.array(BotResponsibilityControlSchema).max(128),
    nextRequestId: BotResponsibilityRequestIdSchema,
  }),
  BotResponsibilityControlReceiptSchema,
  z.strictObject({
    type: z.literal("snapshot"),
    records: z.array(BotResponsibilitySchema).max(128),
    nextRequestId: BotResponsibilityRequestIdSchema,
  }),
  z.strictObject({
    type: z.literal("responsibility"),
    record: BotResponsibilitySchema,
    nextRequestId: BotResponsibilityRequestIdSchema,
  }),
  z.strictObject({
    type: z.literal("recovery"),
    status: z.enum(["not_found", "prepared", "committed", "retired"]),
    record: BotResponsibilitySchema.nullable(),
    nextRequestId: BotResponsibilityRequestIdSchema,
  }),
]);
export type BotResponsibilityTarget = z.infer<typeof BotResponsibilityTargetSchema>;
export type BotResponsibilitySourceRule = z.infer<typeof BotResponsibilitySourceRuleSchema>;
export type BotResponsibility = z.infer<typeof BotResponsibilitySchema>;
export type BotResponsibilityCreateRequest = z.infer<typeof BotResponsibilityCreateRequestSchema>;
export type BotResponsibilityControl = z.infer<typeof BotResponsibilityControlSchema>;
export type BotResponsibilityControlDiagnostic = z.infer<
  typeof BotResponsibilityControlDiagnosticSchema
>;
export type BotResponsibilityControlReceipt = z.infer<typeof BotResponsibilityControlReceiptSchema>;
export type BotResponsibilityReport = z.infer<typeof BotResponsibilityReportSchema>;
export type BotResponsibilitiesRequest = z.infer<typeof BotResponsibilitiesRequestSchema>;
export type BotResponsibilitiesResult = z.infer<typeof BotResponsibilitiesResultSchema>;

/** Deterministic bytes for a client WebCrypto SHA-256 and the host's immutable request digest. */
export function canonicalBotResponsibilityRequest(request: BotResponsibilitiesRequest): string {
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
  return JSON.stringify(sort(BotResponsibilitiesRequestSchema.parse(request)));
}

export const BotResponsibilitiesSessionRequestSchema = z.strictObject({
  type: z.literal("song.responsibilities.request"),
  requestId: z.string().min(1).max(160),
  request: BotResponsibilitiesRequestSchema,
});
export const BotResponsibilitiesSessionResponseSchema = z.strictObject({
  type: z.literal("song.responsibilities.response"),
  payload: z.strictObject({
    requestId: z.string(),
    result: BotResponsibilitiesResultSchema.nullable(),
    error: z.string().nullable(),
  }),
});
