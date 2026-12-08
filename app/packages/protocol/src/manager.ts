import { z } from "zod";

const Id = z.string().min(1).max(256);
const Name = z.string().trim().min(1).max(160);
const Text = z.string().min(1).max(8000);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const Revision = z.number().int().nonnegative();
const RelativePath = z
  .string()
  .min(1)
  .max(2048)
  .refine(
    (value) =>
      !/^(?:[a-z]:|[\\/])/i.test(value) &&
      !value.includes("\0") &&
      !value.replace(/\\/g, "/").split("/").includes(".."),
    "Expected a project-relative path",
  );

export const ManagerScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("host") }).strict(),
  z
    .object({
      kind: z.literal("project"),
      projectId: Id,
      workspaceId: Id,
      agentId: Id,
    })
    .strict(),
]);
export type ManagerScope = z.infer<typeof ManagerScopeSchema>;

export const ManagerPlacementSchema = z
  .object({
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    agentId: Id,
    parentAgentId: Id.nullable(),
    predecessorAgentId: Id.optional(),
    availability: z.enum(["available", "missing", "archived", "changed", "unknown"]).optional(),
  })
  .strict();
export type ManagerPlacement = z.infer<typeof ManagerPlacementSchema>;

export const ManagerResourceSelectionSchema = z
  .object({
    provider: Id,
    model: Id,
    thinkingOptionId: Id.optional(),
    modeId: Id.optional(),
  })
  .strict();
export type ManagerResourceSelection = z.infer<typeof ManagerResourceSelectionSchema>;

export const ManagerLimitsSchema = z
  .object({
    maxConcurrentWorkers: z.number().int().positive().nullable(),
    runningSeconds: z.number().int().positive().max(86400).nullable(),
    reportedCostUsd: z.number().finite().positive().max(100000).nullable(),
  })
  .strict();
export type ManagerLimits = z.infer<typeof ManagerLimitsSchema>;

const SourceBase = {
  id: Id,
  title: Name,
  hostId: Id,
  projectId: Id,
  workspaceId: Id,
  selectionRevision: Revision,
};
export const ManagerSelectedSourceSchema = z.discriminatedUnion("kind", [
  z
    .object({
      ...SourceBase,
      kind: z.literal("local"),
      path: RelativePath,
      format: Id,
    })
    .strict(),
  z
    .object({
      ...SourceBase,
      kind: z.literal("connector"),
      provider: Id,
      url: z
        .string()
        .url()
        .max(2048)
        .refine((value) => {
          try {
            const url = new URL(value);
            return url.protocol === "https:" && !url.username && !url.password;
          } catch {
            return false;
          }
        }),
    })
    .strict(),
]);
export type ManagerSelectedSource = z.infer<typeof ManagerSelectedSourceSchema>;

export const ManagerSourceEvidenceSchema = z
  .object({
    sourceId: Id,
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    selectionRevision: Revision,
    manifestRevision: Revision,
    availability: z.enum([
      "available",
      "unsupported",
      "denied",
      "offline",
      "missing",
      "stale",
      "failed",
    ]),
    revisionKind: z.enum(["file", "content-snapshot"]).optional(),
    revision: Id.optional(),
    digest: Digest.optional(),
    connectionGeneration: Id.optional(),
    readAt: z.string().datetime().optional(),
    limited: z.boolean(),
    passages: z
      .array(
        z
          .object({
            locator: z.string().min(1).max(512),
            text: z.string().max(1200),
          })
          .strict(),
      )
      .max(30),
  })
  .strict();
export type ManagerSourceEvidence = z.infer<typeof ManagerSourceEvidenceSchema>;

export const ManagerSpecialistSchema = z
  .object({
    id: Id,
    role: Name,
    purpose: Text,
    resource: ManagerResourceSelectionSchema,
    placements: z.array(ManagerPlacementSchema).max(100),
  })
  .strict();
export type ManagerSpecialist = z.infer<typeof ManagerSpecialistSchema>;

export const ManagerTeamScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("project"), hostId: Id, projectId: Id }).strict(),
  z.object({ kind: z.literal("cross-project") }).strict(),
]);
export const ManagerTeamSchema = z
  .object({
    id: Id,
    revision: Revision,
    name: Name,
    purpose: Text,
    scope: ManagerTeamScopeSchema,
    members: z.array(ManagerSpecialistSchema).max(100),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict();
export type ManagerTeam = z.infer<typeof ManagerTeamSchema>;
export const ManagerTeamEditSchema = ManagerTeamSchema.omit({
  revision: true,
  createdAt: true,
  updatedAt: true,
});
export type ManagerTeamEdit = z.infer<typeof ManagerTeamEditSchema>;

export const ManagerProjectTargetSchema = z
  .object({
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    name: Name,
    hostName: Name,
  })
  .strict();
export type ManagerProjectTarget = z.infer<typeof ManagerProjectTargetSchema>;

export const ManagerProposalStepSchema = z
  .object({
    id: Id,
    specialistId: Id,
    title: Name,
    objective: Text,
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    resource: ManagerResourceSelectionSchema,
    dependencyIds: z.array(Id).max(100),
    dependencyFailure: z.enum(["block", "continue"]),
    expectedOutputs: z.array(RelativePath).max(100),
    completionCriteria: z.array(Text).min(1).max(100),
  })
  .strict();
export type ManagerProposalStep = z.infer<typeof ManagerProposalStepSchema>;

export const ManagerReviewerAllocationSchema = z
  .object({
    specialistId: Id,
    role: Name,
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    resource: ManagerResourceSelectionSchema,
    criteria: z.array(Text).min(1).max(100),
  })
  .strict();
export type ManagerReviewerAllocation = z.infer<typeof ManagerReviewerAllocationSchema>;

export const ManagerProposalSchema = z
  .object({
    revision: Revision,
    digest: Digest,
    title: Name,
    outcome: Text,
    projects: z.array(ManagerProjectTargetSchema).min(1).max(100),
    teamId: Id,
    teamName: Name,
    teamPurpose: Text,
    sources: z.array(ManagerSelectedSourceSchema).max(100),
    manifestRevision: Revision,
    sourceEvidence: z.array(ManagerSourceEvidenceSchema).max(100),
    steps: z.array(ManagerProposalStepSchema).min(1).max(100),
    reviewer: ManagerReviewerAllocationSchema,
    limits: ManagerLimitsSchema,
    output: z.object({ hostId: Id, projectId: Id, workspaceId: Id, path: RelativePath }).strict(),
    newProject: z.object({ name: Name, purpose: Text }).strict().optional(),
  })
  .strict();
export type ManagerProposal = z.infer<typeof ManagerProposalSchema>;
export const ManagerProposalEditSchema = ManagerProposalSchema.omit({
  revision: true,
  digest: true,
});
export type ManagerProposalEdit = z.infer<typeof ManagerProposalEditSchema>;

export const ManagerDeliverableSchema = z
  .object({
    id: Id,
    name: Name,
    mimeType: z.string().min(1).max(256),
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    agentId: Id,
    path: RelativePath,
    fileReference: Id,
    revision: Id,
    digest: Digest,
    sizeBytes: z.number().int().nonnegative(),
    availability: z.enum(["available", "missing", "denied", "stale", "unsupported"]),
  })
  .strict();
export type ManagerDeliverable = z.infer<typeof ManagerDeliverableSchema>;

export const ManagerReviewSchema = z
  .object({
    attemptId: Id,
    resultRevision: Revision,
    status: z.enum([
      "pending",
      "working",
      "passed",
      "needs_rework",
      "unavailable",
      "stale",
      "failed",
    ]),
    reviewer: ManagerPlacementSchema.optional(),
    turnId: Id.optional(),
    itemId: Id.optional(),
    evidenceDigest: Digest.optional(),
    outputDigests: z.array(Digest).max(100),
    summary: z.string().max(2000),
    completedAt: z.string().datetime().optional(),
  })
  .strict();
export type ManagerReview = z.infer<typeof ManagerReviewSchema>;

export const ManagerTaskStateSchema = z.enum([
  "proposed",
  "awaiting_approval",
  "queued",
  "working",
  "needs_input",
  "in_review",
  "ready",
  "complete",
  "failed",
  "cancelled",
  "uncertain",
  "waiting_remote",
]);
export type ManagerTaskState = z.infer<typeof ManagerTaskStateSchema>;
export const ManagerTaskSchema = z
  .object({
    id: Id,
    revision: Revision,
    managerId: Id,
    request: Text,
    outcome: Text,
    executionGeneration: Revision.optional(),
    state: ManagerTaskStateSchema,
    proposal: ManagerProposalSchema,
    delegated: z
      .object({
        sourceHostId: Id,
        sourceTaskId: Id,
        sourceManagerId: Id,
        proposalRevision: Revision,
        proposalDigest: Digest,
      })
      .strict()
      .optional(),
    approved: z
      .object({
        proposalRevision: Revision,
        proposalDigest: Digest,
        approvedAt: z.string().datetime(),
        requestId: Id,
      })
      .strict()
      .optional(),
    resultRevision: Revision,
    queue: z.object({ parentId: Id, requestId: Id, batchId: Id }).strict().optional(),
    deliverables: z.array(ManagerDeliverableSchema).max(100),
    review: ManagerReviewSchema.optional(),
    failure: z
      .object({ code: Id, message: z.string().max(2000) })
      .strict()
      .optional(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict();
export type ManagerTask = z.infer<typeof ManagerTaskSchema>;

export const ManagerIdentitySchema = z
  .object({
    id: Id,
    hostId: Id,
    agentId: Id,
    workspaceId: Id,
    scope: ManagerScopeSchema,
  })
  .strict();
export type ManagerIdentity = z.infer<typeof ManagerIdentitySchema>;
export const ManagerSupportSchema = z
  .object({
    coordinatorSupported: z.boolean(),
    backgroundSupported: z.boolean(),
    remoteSupported: z.boolean(),
    supportedProviders: z.array(Id).max(100),
    reasons: z.array(z.string().max(1000)).max(20),
  })
  .strict();
export type ManagerSupport = z.infer<typeof ManagerSupportSchema>;
export const ManagerProjectContextSchema = z
  .object({
    hostId: Id,
    projectId: Id,
    workspaceId: Id,
    name: z.string().max(512),
    hostName: z.string().max(512).optional(),
    revision: Revision,
    description: z.string().max(8000),
    sources: z.array(ManagerSelectedSourceSchema).max(100),
  })
  .strict();
export type ManagerProjectContext = z.infer<typeof ManagerProjectContextSchema>;
export const ManagerSnapshotSchema = z
  .object({
    version: z.literal(1),
    revision: Revision,
    manager: ManagerIdentitySchema,
    teams: z.array(ManagerTeamSchema).max(100),
    tasks: z.array(ManagerTaskSchema).max(100),
    support: ManagerSupportSchema,
    nextCursor: Id.nullable(),
    projects: z.array(ManagerProjectContextSchema).max(100).optional(),
  })
  .strict();
export type ManagerSnapshot = z.infer<typeof ManagerSnapshotSchema>;

const TaskRevision = { taskId: Id, expectedRevision: Revision };
export const ManagerInputSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("resolve"), scope: ManagerScopeSchema }).strict(),
  z.object({ action: z.literal("snapshot"), managerId: Id, cursor: Id.optional() }).strict(),
  z
    .object({
      action: z.literal("propose"),
      managerId: Id,
      request: Text,
      proposal: ManagerProposalEditSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("updateProposal"),
      ...TaskRevision,
      proposal: ManagerProposalEditSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("approve"),
      ...TaskRevision,
      proposalRevision: Revision,
      proposalDigest: Digest,
    })
    .strict(),
  z.object({ action: z.literal("cancel"), ...TaskRevision }).strict(),
  z
    .object({
      action: z.literal("saveTeam"),
      managerId: Id,
      team: ManagerTeamEditSchema,
      expectedRevision: Revision.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("rollover"),
      managerId: Id,
      teamId: Id,
      specialistId: Id,
      expectedRevision: Revision,
      placement: ManagerPlacementSchema,
    })
    .strict(),
  z
    .object({
      action: z.literal("setProjectContext"),
      managerId: Id,
      hostId: Id,
      projectId: Id,
      workspaceId: Id,
      expectedRevision: Revision,
      description: z.string().max(8000),
      sources: z.array(ManagerSelectedSourceSchema).max(100),
    })
    .strict(),
]);
export type ManagerInput = z.infer<typeof ManagerInputSchema>;

export const ManagerErrorCodeSchema = z.enum([
  "MANAGER_UNAVAILABLE",
  "MANAGER_PROVIDER_UNSUPPORTED",
  "MANAGER_ACCESS_DENIED",
  "MANAGER_SCOPE_INVALID",
  "MANAGER_REVISION_CONFLICT",
  "MANAGER_APPROVAL_REQUIRED",
  "MANAGER_SOURCE_UNAVAILABLE",
  "MANAGER_REVIEW_REQUIRED",
  "MANAGER_RESULT_STALE",
  "MANAGER_EXECUTION_UNCERTAIN",
  "MANAGER_STORAGE_FAILED",
  "MANAGER_INVALID_REQUEST",
  "MANAGER_STORAGE_UNAVAILABLE",
  "MANAGER_RECORD_INVALID",
  "MANAGER_REQUEST_CONFLICT",
  "MANAGER_RESOLUTION_UNCERTAIN",
  "MANAGER_PLACEMENT_CHANGED",
  "MANAGER_REVIEW_UNAVAILABLE",
]);
export type ManagerErrorCode = z.infer<typeof ManagerErrorCodeSchema>;
export const ManagerResultSchema = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), snapshot: ManagerSnapshotSchema }).strict(),
  z
    .object({
      ok: z.literal(false),
      code: ManagerErrorCodeSchema,
      message: z.string().max(2000),
      uncertain: z.boolean(),
      snapshot: ManagerSnapshotSchema.optional(),
    })
    .strict(),
]);
export type ManagerResult = z.infer<typeof ManagerResultSchema>;

export const ManagerRequestSchema = z
  .object({
    type: z.literal("manager.request"),
    requestId: Id,
    input: ManagerInputSchema,
  })
  .strict();
export const ManagerResponseSchema = z
  .object({
    type: z.literal("manager.response"),
    payload: z.object({ requestId: Id, result: ManagerResultSchema }).strict(),
  })
  .strict();
