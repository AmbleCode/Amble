// Shared work-item-tracking data contracts. Host access and execution ports remain server-owned.
import { z } from "zod";

const id = z.string().trim().min(1).max(200);
const timestamp = z.string().datetime();
const revisionNumber = z.number().int().positive();
const optionalId = id.nullable();

/** Exact host/owner/name identity. A matching local remote is never an authorization scope. */
export const WorkItemRepositorySchema = z.strictObject({
  host: z.string().trim().min(1).max(253),
  path: z.string().trim().min(1).max(512),
});
export type WorkItemRepository = z.infer<typeof WorkItemRepositorySchema>;

export const WorkItemSourceSchema = z.strictObject({
  kind: z.enum(["issue", "pull"]),
  number: z.number().int().positive().max(2_147_483_647),
  /** Canonical https URL derived from the supplied link; query and fragment removed. */
  url: z.string().trim().min(1).max(2048),
  repository: WorkItemRepositorySchema,
});
export type WorkItemSource = z.infer<typeof WorkItemSourceSchema>;

/** A forge observation is only written by explicit refresh. Unavailable stays unknown. */
export const WorkItemObservedStateSchema = z.strictObject({
  state: z.enum(["open", "closed", "merged", "unknown"]),
  revision: optionalId,
  title: z.string().trim().min(1).max(300).nullable(),
  ref: optionalId,
  headSha: optionalId,
  observedAt: timestamp,
});
export type WorkItemObservedState = z.infer<typeof WorkItemObservedStateSchema>;

/**
 * A claim is the person explicitly associating a work item with an agent turn.
 * Delivery records what the existing safe-send owner proved about that turn.
 * Neither field asserts that the work is complete or verified.
 */
export const WorkItemAssignmentSchema = z.strictObject({
  id,
  agentId: id,
  conversationId: optionalId,
  messageId: id,
  claimedAt: timestamp,
  /** Local checkout revision that was current when the claim was recorded. */
  revision: id,
  /** Last observed remote revision at claim time; null means unknown. */
  sourceRevision: optionalId,
  delivery: z.enum(["pending", "confirmed", "rejected", "unknown"]),
  settledAt: timestamp.nullable(),
});
export type WorkItemAssignment = z.infer<typeof WorkItemAssignmentSchema>;

export const WorkItemCheckSchema = z.strictObject({
  receiptId: id,
  kind: z.enum(["test", "browser", "lint", "typecheck", "build"]),
  label: z.string().trim().min(1).max(240),
  status: z.enum(["passed", "failed", "unknown"]),
  /** Tested source revision supplied by the existing receipt owner. */
  revision: id,
  sourceRevision: optionalId,
  finishedAt: timestamp,
  observedAt: timestamp,
  linkedAt: timestamp,
});
export type WorkItemCheck = z.infer<typeof WorkItemCheckSchema>;

export const WorkItemVerificationSchema = z.strictObject({
  receiptId: id,
  status: z.enum(["passed", "failed"]),
  revision: id,
  sourceRevision: optionalId,
  finishedAt: timestamp,
  recordedAt: timestamp,
});
export type WorkItemVerification = z.infer<typeof WorkItemVerificationSchema>;

export const WorkItemSchema = z.strictObject({
  id,
  projectId: id,
  workspaceId: id,
  source: WorkItemSourceSchema,
  /** Person-supplied local label. A forge title never overwrites it. */
  title: z.string().trim().min(1).max(300).nullable(),
  /** Record revision used for compare-and-swap updates. */
  revision: revisionNumber,
  observed: WorkItemObservedStateSchema.nullable(),
  assignments: z.array(WorkItemAssignmentSchema).max(20),
  checks: z.array(WorkItemCheckSchema).max(40),
  completion: z.enum(["open", "fix-proposed", "verified", "failed"]),
  verification: WorkItemVerificationSchema.nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
  withdrawnAt: timestamp.nullable(),
});
export type WorkItemRecord = z.infer<typeof WorkItemSchema>;

export const WorkItemCheckViewSchema = WorkItemCheckSchema.extend({
  freshness: z.enum(["current", "stale", "unknown"]),
});
export type WorkItemCheckView = z.infer<typeof WorkItemCheckViewSchema>;

export const WorkItemViewSchema = WorkItemSchema.extend({
  checks: z.array(WorkItemCheckViewSchema).max(40),
  /** Current local revision read through the existing project source owner. */
  currentSourceRevision: optionalId,
  /** Local checkout versus the last observed pull head. Never a forge availability claim. */
  sourceFreshness: z.enum(["current", "stale", "unknown", "missing"]),
  /** Unknown unless an explicit refresh returned a real forge state. */
  remoteState: z.enum(["open", "closed", "merged", "unknown"]),
});
export type WorkItemView = z.infer<typeof WorkItemViewSchema>;

export const WorkItemTrackingStateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  items: z.array(WorkItemSchema).max(200),
});
export type WorkItemTrackingState = z.infer<typeof WorkItemTrackingStateSchema>;

export const WorkItemLinkRequestSchema = z.strictObject({
  url: z.string().trim().min(1).max(2048),
  title: z.string().trim().min(1).max(300).nullable(),
});
export type WorkItemLinkRequest = z.infer<typeof WorkItemLinkRequestSchema>;

export const WorkItemRefreshRequestSchema = z.strictObject({
  id,
  expectedRevision: revisionNumber,
});
export type WorkItemRefreshRequest = z.infer<typeof WorkItemRefreshRequestSchema>;

export const WorkItemAssignmentRequestSchema = z.strictObject({
  id,
  agentId: id,
  conversationId: optionalId,
  messageId: id,
  revision: id,
  sourceRevision: optionalId,
});
export type WorkItemAssignmentRequest = z.infer<typeof WorkItemAssignmentRequestSchema>;

export const WorkItemSettlementRequestSchema = z.strictObject({
  id,
  messageId: id,
  delivery: z.enum(["confirmed", "rejected", "unknown"]),
});
export type WorkItemSettlementRequest = z.infer<typeof WorkItemSettlementRequestSchema>;

export const WorkItemProposalRequestSchema = z.strictObject({
  id,
  expectedRevision: revisionNumber,
});
export type WorkItemProposalRequest = z.infer<typeof WorkItemProposalRequestSchema>;

export const WorkItemCheckRequestSchema = z.strictObject({
  id,
  expectedRevision: revisionNumber,
  receiptId: id,
});
export type WorkItemCheckRequest = z.infer<typeof WorkItemCheckRequestSchema>;

export const WorkItemWithdrawRequestSchema = z.strictObject({
  id,
  expectedRevision: revisionNumber,
});
export type WorkItemWithdrawRequest = z.infer<typeof WorkItemWithdrawRequestSchema>;

export const WorkItemActionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({ action: z.literal("link"), request: WorkItemLinkRequestSchema }),
  z.strictObject({ action: z.literal("refresh"), request: WorkItemRefreshRequestSchema }),
  z.strictObject({ action: z.literal("assign"), request: WorkItemAssignmentRequestSchema }),
  z.strictObject({ action: z.literal("settle"), request: WorkItemSettlementRequestSchema }),
  z.strictObject({ action: z.literal("propose"), request: WorkItemProposalRequestSchema }),
  z.strictObject({ action: z.literal("check"), request: WorkItemCheckRequestSchema }),
  z.strictObject({ action: z.literal("withdraw"), request: WorkItemWithdrawRequestSchema }),
]);
export type WorkItemAction = z.infer<typeof WorkItemActionSchema>;

export const WorkItemResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("items"),
    items: z.array(WorkItemViewSchema).max(200),
  }),
  z.strictObject({ type: z.literal("item"), item: WorkItemViewSchema }),
]);
export type WorkItemResult = z.infer<typeof WorkItemResultSchema>;
