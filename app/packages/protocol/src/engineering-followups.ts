import { z } from "zod";
import {
  GitHistorySkillsRequestSchema,
  GitHistorySkillsResultSchema,
} from "./git-history-skills.js";
import { WorkItemActionSchema, WorkItemResultSchema } from "./work-item-tracking.js";
import {
  CHECKPOINT_LIMITS,
  CheckpointTargetScopeSchema,
  CheckpointSourceSchema,
  CHECKPOINT_VERIFICATION_KINDS,
  CHECKPOINT_VERIFICATION_STATUSES,
} from "./verification-checkpoints.js";

const id = z.string().min(1).max(200);
const revision = z.string().min(1).max(256).nullable();
const checkpointState = z.enum(["current", "stale", "unknown"]);
const path = z.string().min(1).max(1024);

export const VerificationCheckpointInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("save"),
    name: z.string().min(1).max(CHECKPOINT_LIMITS.name),
    expectedRevision: revision,
    replaceId: id.optional(),
    receiptIds: z.array(id).max(CHECKPOINT_LIMITS.verifications).optional(),
  }),
  z.strictObject({ action: z.literal("compare"), fromId: id, toId: id.optional() }),
  z.strictObject({ action: z.literal("remove"), id, expectedRevision: revision }),
]);
export type VerificationCheckpointInput = z.infer<typeof VerificationCheckpointInputSchema>;

export const VerificationCheckpointSummarySchema = z.strictObject({
  version: z.literal(1),
  id,
  name: z.string().min(1).max(CHECKPOINT_LIMITS.name),
  createdAt: z.string().datetime(),
  source: CheckpointSourceSchema,
  measured: z.boolean(),
  fileCount: z.number().int().nonnegative().max(CHECKPOINT_LIMITS.files).nullable(),
  verificationCount: z.number().int().nonnegative().max(CHECKPOINT_LIMITS.verifications),
  freshness: checkpointState,
});
const side = z.strictObject({
  id: id.nullable(),
  name: z.string().min(1).max(CHECKPOINT_LIMITS.name),
  createdAt: z.string().datetime(),
  source: CheckpointSourceSchema,
  measured: z.boolean(),
  freshness: checkpointState,
});
export const VerificationCheckpointComparisonSchema = z.strictObject({
  version: z.literal(1),
  scope: CheckpointTargetScopeSchema,
  from: side,
  to: side,
  comparable: z.boolean(),
  reason: z.enum(["ok", "source-unknown", "files-unknown", "not-measured"]),
  freshness: checkpointState,
  files: z.strictObject({
    added: z.array(path).max(CHECKPOINT_LIMITS.comparisonChanges),
    changed: z.array(path).max(CHECKPOINT_LIMITS.comparisonChanges),
    removed: z.array(path).max(CHECKPOINT_LIMITS.comparisonChanges),
    truncated: z.boolean(),
  }),
  verifications: z.strictObject({
    changes: z
      .array(
        z.strictObject({
          key: z.string().min(1).max(1000),
          kind: z.enum(CHECKPOINT_VERIFICATION_KINDS),
          label: z.string().min(1).max(CHECKPOINT_LIMITS.label),
          before: z.enum(CHECKPOINT_VERIFICATION_STATUSES).nullable(),
          after: z.enum(CHECKPOINT_VERIFICATION_STATUSES).nullable(),
          change: z.enum(["added", "removed", "passing", "failing", "changed", "unknown"]),
        }),
      )
      .max(CHECKPOINT_LIMITS.comparisonChanges),
    unchanged: z.number().int().nonnegative(),
    unknown: z.number().int().nonnegative(),
    truncated: z.boolean(),
  }),
  observedAt: z.string().datetime(),
});

export const VerificationCheckpointResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("listed"),
    revision,
    checkpoints: z.array(VerificationCheckpointSummarySchema).max(CHECKPOINT_LIMITS.checkpoints),
  }),
  z.strictObject({
    type: z.literal("saved"),
    revision: z.string().min(1).max(256),
    checkpoint: VerificationCheckpointSummarySchema,
  }),
  z.strictObject({
    type: z.literal("removed"),
    revision,
    checkpoints: z.array(VerificationCheckpointSummarySchema).max(CHECKPOINT_LIMITS.checkpoints),
  }),
  z.strictObject({
    type: z.literal("compared"),
    comparison: VerificationCheckpointComparisonSchema,
  }),
]);
export type VerificationCheckpointResult = z.infer<typeof VerificationCheckpointResultSchema>;

export const EngineeringFollowupInputSchema = z.discriminatedUnion("feature", [
  z.strictObject({
    feature: z.literal("git-history-skills"),
    request: GitHistorySkillsRequestSchema,
  }),
  z.strictObject({ feature: z.literal("work-items"), request: WorkItemActionSchema }),
  z.strictObject({ feature: z.literal("checkpoints"), request: VerificationCheckpointInputSchema }),
]);
export type EngineeringFollowupInput = z.infer<typeof EngineeringFollowupInputSchema>;
export const EngineeringFollowupResultSchema = z.discriminatedUnion("feature", [
  z.strictObject({
    feature: z.literal("git-history-skills"),
    result: GitHistorySkillsResultSchema,
  }),
  z.strictObject({ feature: z.literal("work-items"), result: WorkItemResultSchema }),
  z.strictObject({ feature: z.literal("checkpoints"), result: VerificationCheckpointResultSchema }),
]);
export type EngineeringFollowupResult = z.infer<typeof EngineeringFollowupResultSchema>;

const scope = {
  projectId: id,
  workspaceId: id,
  cwd: z.string().min(1).max(4096),
};
export const EngineeringFollowupRequestSchema = z.strictObject({
  type: z.literal("workspace.engineering_followups.request"),
  requestId: id,
  ...scope,
  input: EngineeringFollowupInputSchema,
});
export type EngineeringFollowupRequest = z.infer<typeof EngineeringFollowupRequestSchema>;
export const EngineeringFollowupResponseSchema = z.strictObject({
  type: z.literal("workspace.engineering_followups.response"),
  payload: z.strictObject({
    requestId: id,
    ...scope,
    action: z.enum([
      "analyze",
      "preview",
      "submit",
      "list",
      "link",
      "refresh",
      "assign",
      "settle",
      "propose",
      "check",
      "withdraw",
      "save",
      "compare",
      "remove",
    ]),
    result: EngineeringFollowupResultSchema,
  }),
});
export type EngineeringFollowupResponse = z.infer<typeof EngineeringFollowupResponseSchema>;
