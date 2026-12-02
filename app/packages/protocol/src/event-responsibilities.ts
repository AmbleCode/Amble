import { z } from "zod";

export const EventResponsibilityScopeSchema = z.strictObject({
  projectId: z.string().min(1).max(256),
  workspaceId: z.string().min(1).max(256),
  scriptName: z.string().min(1).max(120),
});
export const EventWorkflowReviewInputSchema = z.strictObject({
  conversationId: z.string().min(1).max(256),
  prompt: z.string().min(1).max(4096),
  runningSeconds: z.number().int().min(1).max(86400),
  reportedCostUsd: z.number().finite().positive().max(100000).nullable(),
});
export const EventWorkflowSnapshotSchema = z.strictObject({
  enabled: z.boolean(),
  reviewRequired: z.boolean(),
  reviewed: EventWorkflowReviewInputSchema.extend({
    reviewHash: z.string().regex(/^[a-f0-9]{64}$/u),
    provider: z.string().max(256),
    model: z.string().max(256),
    mode: z.string().max(256).nullable(),
  }).nullable(),
  results: z
    .array(
      z.strictObject({
        proposalId: z.string().regex(/^[a-f0-9]{64}$/u),
        agentId: z.string().uuid(),
        requestIdentity: z.string().max(200),
        state: z.enum(["claimed", "admitted", "started", "unknown", "blocked"]),
        phase: z.enum(["claim", "create", "limits", "start", "complete"]).optional(),
        diagnosticCode: z.literal("event_workflow_unknown").optional(),
      }),
    )
    .max(100),
});
export type EventWorkflowSnapshot = z.infer<typeof EventWorkflowSnapshotSchema>;
export type EventWorkflowReviewInput = z.infer<typeof EventWorkflowReviewInputSchema>;
export const EventWorkflowActionSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("review"), input: EventWorkflowReviewInputSchema }),
  z.strictObject({
    action: z.literal("enable"),
    enabled: z.boolean(),
    reviewHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .optional(),
  }),
  z.strictObject({
    action: z.literal("reconcile"),
    proposalId: z.string().regex(/^[a-f0-9]{64}$/u),
  }),
]);
export type EventWorkflowAction = z.infer<typeof EventWorkflowActionSchema>;
export const EventResponsibilitySnapshotSchema = z.strictObject({
  scope: EventResponsibilityScopeSchema,
  enabled: z.boolean(),
  availability: z.enum(["listening", "disabled", "unavailable", "capacity"]),
  proposals: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[a-f0-9]{64}$/u),
        executionId: z.string().min(1).max(256),
        exitCode: z.number().int(),
        observedAt: z.number().finite().nonnegative(),
        state: z.enum(["review", "handed_off"]),
      }),
    )
    .max(100),
  monitoring: z.literal("connected_session"),
  offlinePolicy: z.string().max(1000),
  workflow: EventWorkflowSnapshotSchema.optional(),
  workflowUnavailable: z.boolean().optional(),
});
export const EventResponsibilityClaimSchema = z.strictObject({
  proposalId: z.string().regex(/^[a-f0-9]{64}$/u),
  prompt: z.string().max(4096),
  workspaceId: z.string().min(1).max(256),
});
const Request = z.strictObject({
  requestId: z.string().min(1).max(200),
  scope: EventResponsibilityScopeSchema,
  includeWorkflow: z.boolean().optional(),
});
export const EventResponsibilitySnapshotRequestSchema = Request.extend({
  type: z.literal("workspace.event.responsibility.snapshot.request"),
});
export const EventResponsibilitySetEnabledRequestSchema = Request.extend({
  type: z.literal("workspace.event.responsibility.enable.request"),
  enabled: z.boolean(),
  workflow: EventWorkflowActionSchema.optional(),
});
export const EventResponsibilityClaimRequestSchema = Request.extend({
  type: z.literal("workspace.event.responsibility.claim.request"),
  proposalId: z.string().regex(/^[a-f0-9]{64}$/u),
});
const SnapshotPayload = z.strictObject({
  requestId: z.string(),
  snapshot: EventResponsibilitySnapshotSchema,
});
export const EventResponsibilitySnapshotResponseSchema = z.strictObject({
  type: z.literal("workspace.event.responsibility.snapshot.response"),
  payload: SnapshotPayload,
});
export const EventResponsibilitySetEnabledResponseSchema = z.strictObject({
  type: z.literal("workspace.event.responsibility.enable.response"),
  payload: SnapshotPayload,
});
export const EventResponsibilityClaimResponseSchema = z.strictObject({
  type: z.literal("workspace.event.responsibility.claim.response"),
  payload: z.strictObject({ requestId: z.string(), claim: EventResponsibilityClaimSchema }),
});
export type EventResponsibilityScope = z.infer<typeof EventResponsibilityScopeSchema>;
export type EventResponsibilitySnapshot = z.infer<typeof EventResponsibilitySnapshotSchema>;
export type EventResponsibilityClaim = z.infer<typeof EventResponsibilityClaimSchema>;
