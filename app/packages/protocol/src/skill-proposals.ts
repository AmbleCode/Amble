import { z } from "zod";

/**
 * Owner review of skill proposals that agents queued (ADR-0198). One request and one response
 * type carry six operations so the wire surface stays small. Every operation is owner-only
 * (`daemon.manage` plus the host's live owner check); an agent can never decide a proposal.
 */
const ProposalId = z.string().min(1).max(100);
const Digest = z.string().regex(/^[a-f0-9]{64}$/u);
const ProposalStatus = z.enum(["pending", "approved", "rejected", "stale"]);

export const SkillProposalSummarySchema = z.strictObject({
  proposalId: ProposalId,
  action: z.enum(["create", "patch", "archive"]),
  skillName: z.string().max(100),
  scope: z.enum(["project", "user"]),
  projectId: z.string().max(150),
  status: ProposalStatus,
  origin: z.enum(["learn", "refine", "curator", "agent"]),
  rationale: z.string().max(2000),
  createdAt: z.number(),
  decidedAt: z.number().optional(),
  scanStatus: z.enum(["scanned", "unscanned"]),
  scanSeverity: z.enum(["none", "review", "block-recommended"]),
});

/**
 * COMPAT(botSuggestions): `list_suggestions` rows carry who proposed them, which the older `list`
 * summary deliberately leaves out (an earlier app refuses a response with an unknown field).
 */
export const SkillSuggestionSummarySchema = SkillProposalSummarySchema.extend({
  proposedBy: z.strictObject({ agentId: z.string().max(200), projectId: z.string().max(150) }),
});

export const SkillProposalReviewSchema = z.strictObject({
  proposal: SkillProposalSummarySchema,
  /** Echo this back to approve exactly what was shown. */
  digest: Digest,
  stale: z.boolean(),
  currentRevision: z.string().max(100).nullable(),
  diff: z.strictObject({
    lines: z
      .array(z.strictObject({ type: z.enum(["add", "del", "ctx"]), text: z.string().max(4000) }))
      .max(4000),
    added: z.number(),
    removed: z.number(),
    replacedWhole: z.boolean(),
  }),
  references: z
    .array(z.strictObject({ path: z.string().max(240), content: z.string().max(64 * 1024) }))
    .max(8),
  scan: z.strictObject({
    status: z.enum(["scanned", "unscanned"]),
    severity: z.enum(["none", "review", "block-recommended"]),
    /** A completed clean scan needs no acknowledgement; anything else does. */
    requiresAcknowledgement: z.boolean(),
    findings: z
      .array(
        z.strictObject({
          kind: z.string().max(80),
          message: z.string().max(300),
          path: z.string().max(240).optional(),
        }),
      )
      .max(200),
  }),
});

export const SkillProposalsOperationSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("list"),
    projectId: z.string().max(150).optional(),
    status: ProposalStatus.optional(),
  }),
  /** COMPAT(botSuggestions): like `list`, plus who proposed each row. Filters are optional. */
  z.strictObject({
    action: z.literal("list_suggestions"),
    agentId: z.string().min(1).max(200).optional(),
    projectId: z.string().max(150).optional(),
    status: ProposalStatus.optional(),
  }),
  z.strictObject({ action: z.literal("review"), proposalId: ProposalId }),
  /**
   * COMPAT(botSuggestions): Owner edit of a pending `create` or `patch` proposal's resulting
   * SKILL.md. Bound to the reviewed digest; writes nothing to the skill catalog.
   */
  z.strictObject({
    action: z.literal("revise"),
    proposalId: ProposalId,
    expectedDigest: Digest,
    content: z.string().min(1).max(24000),
  }),
  z.strictObject({
    action: z.literal("approve"),
    proposalId: ProposalId,
    reviewedDigest: Digest,
    acknowledgeScan: z.boolean().optional(),
  }),
  z.strictObject({
    action: z.literal("reject"),
    proposalId: ProposalId,
    note: z.string().max(500).optional(),
  }),
]);

export const SkillProposalsRequestSchema = z.strictObject({
  type: z.literal("agent.skills.proposals.request"),
  requestId: z.string().max(200),
  operation: SkillProposalsOperationSchema,
});

export const SkillProposalsResultSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("list"),
    proposals: z.array(SkillProposalSummarySchema).max(300),
  }),
  z.strictObject({
    action: z.literal("suggestions"),
    proposals: z.array(SkillSuggestionSummarySchema).max(300),
  }),
  z.strictObject({
    action: z.literal("revised"),
    proposalId: ProposalId,
    digest: Digest,
    scan: SkillProposalReviewSchema.shape.scan,
  }),
  z.strictObject({ action: z.literal("review"), review: SkillProposalReviewSchema }),
  z.strictObject({
    action: z.literal("approve"),
    status: z.literal("approved"),
    revision: z.string().max(100).nullable(),
  }),
  z.strictObject({ action: z.literal("reject"), status: z.literal("rejected") }),
]);

export const SkillProposalsResponseSchema = z.strictObject({
  type: z.literal("agent.skills.proposals.response"),
  payload: z.strictObject({ requestId: z.string(), result: SkillProposalsResultSchema }),
});

export type SkillProposalsOperation = z.infer<typeof SkillProposalsOperationSchema>;
export type SkillProposalsResult = z.infer<typeof SkillProposalsResultSchema>;
export type SkillProposalSummaryWire = z.infer<typeof SkillProposalSummarySchema>;
export type SkillSuggestionSummaryWire = z.infer<typeof SkillSuggestionSummarySchema>;
export type SkillProposalReviewWire = z.infer<typeof SkillProposalReviewSchema>;
