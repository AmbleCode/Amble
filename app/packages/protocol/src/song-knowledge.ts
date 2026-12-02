import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const title = z.string().trim().min(1).max(160);
export const SongKnowledgePolicySchema = z.strictObject({
  research: z.boolean(),
  memory: z.boolean(),
  learning: z.boolean(),
  skillDelivery: z.boolean(),
});
export const SongEnrollmentSchema = z.strictObject({
  id,
  enabled: z.boolean(),
  createdAt: revision,
  epoch: z.string().min(1).max(160).nullable(),
  sequence: revision.nullable(),
});
export const SongKnowledgeBindingSchema = z.strictObject({
  agentId: id,
  dotId: id,
  revision,
  pageBindingRevision: revision,
  policy: SongKnowledgePolicySchema,
  enrollment: SongEnrollmentSchema,
});
export const SongKnowledgeOriginSchema = z.strictObject({
  agentId: id,
  dotId: id,
  bindingRevision: revision,
  pageBindingRevision: revision,
  enrollmentId: id,
  createdAt: revision,
  method: z.enum(["agent-reported", "explicit-save"]),
});
/** Inert source references. These are never fetched by the metadata service. */
export const SongResearchSourceSchema = z.strictObject({
  title,
  url: z
    .string()
    .max(4096)
    .url()
    .refine((value) => {
      try {
        const url = new URL(value);
        return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password;
      } catch {
        return false;
      }
    }),
  excerpt: z.string().max(4000),
});
export const SongResearchDraftSchema = z
  .strictObject({
    title,
    query: z.string().trim().min(1).max(4000),
    brief: z.string().max(24000),
    sources: z.array(SongResearchSourceSchema).max(16),
    status: z.enum(["complete", "partial", "failed", "cancelled"]),
    limitations: z.array(z.string().max(1000)).max(12),
    errorCode: z
      .enum(["SEARCH_UNAVAILABLE", "SOURCE_DENIED", "SOURCE_FAILED", "CANCELLED"])
      .nullable(),
  })
  .superRefine((draft, ctx) => {
    if (
      draft.status === "complete" &&
      (!draft.brief.trim() || !draft.sources.length || draft.errorCode)
    )
      ctx.addIssue({ code: "custom", message: "A complete capture requires a brief and sources" });
    if (draft.status === "failed" && !draft.errorCode)
      ctx.addIssue({ code: "custom", message: "A failed capture requires a diagnostic" });
  });
export const SongResearchCaptureSchema = z.strictObject({
  id,
  requestId: id,
  digest,
  draft: SongResearchDraftSchema,
  origin: SongKnowledgeOriginSchema,
  archived: z.boolean(),
  learningEligible: z.boolean(),
});
export const SongSpecialistMemorySchema = z.strictObject({
  id,
  title,
  text: z.string().trim().min(1).max(4000),
  revision,
  enabled: z.boolean(),
  deleted: z.boolean(),
  origin: SongKnowledgeOriginSchema,
  updatedAt: revision,
});
export const SongLearningProposalSchema = z.strictObject({
  id,
  requestId: id,
  digest,
  kind: z.enum(["memory", "skill"]),
  title,
  content: z.string().trim().min(1).max(24000),
  captureIds: z.array(id).min(1).max(12),
  origin: SongKnowledgeOriginSchema,
  decision: z.enum(["pending", "approved", "declined"]),
  decidedAt: revision.nullable(),
  memoryId: id.nullable(),
  appliedSkill: z
    .strictObject({ id: z.string().min(1).max(150), projectId: id.nullable(), revision: digest })
    .nullable(),
});
export const SongKnowledgeCleanupReceiptSchema = z.strictObject({
  previousGeneration: revision,
  generation: revision,
  digest,
  removedMemories: revision,
  removedProposals: revision,
  removedCaptures: revision,
});
export const SongKnowledgeCleanupPreviewSchema = z.strictObject({
  generation: revision,
  digest,
  memories: z.array(SongSpecialistMemorySchema).max(128),
  proposals: z.array(SongLearningProposalSchema).max(128),
  captures: z.array(SongResearchCaptureSchema).max(256),
  retainedPending: revision,
  retainedUnappliedSkills: revision,
});
export const SongKnowledgeSnapshotSchema = z.strictObject({
  generation: revision,
  binding: SongKnowledgeBindingSchema.nullable(),
  latestCapture: SongResearchCaptureSchema.nullable(),
  archive: z.array(SongResearchCaptureSchema).max(64),
  memories: z.array(SongSpecialistMemorySchema).max(128),
  proposals: z.array(SongLearningProposalSchema).max(128),
});
export const SongKnowledgeRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("snapshot"), agentId: id }),
  z.strictObject({
    action: z.literal("bind_policy"),
    agentId: id,
    expectedRevision: revision,
    policy: SongKnowledgePolicySchema,
  }),
  z.strictObject({
    action: z.literal("record_research"),
    agentId: id,
    generation: revision.optional(),
    requestId: id,
    draft: SongResearchDraftSchema,
  }),
  z.strictObject({ action: z.literal("read_capture"), agentId: id, captureId: id }),
  z.strictObject({
    action: z.literal("archive_capture"),
    agentId: id,
    captureId: id,
    archived: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("save_memory"),
    agentId: id,
    generation: revision.optional(),
    memoryId: id,
    expectedRevision: revision,
    title,
    text: z.string().trim().min(1).max(4000),
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("delete_memory"),
    agentId: id,
    memoryId: id,
    expectedRevision: revision,
  }),
  z.strictObject({
    action: z.literal("propose_learning"),
    agentId: id,
    generation: revision.optional(),
    requestId: id,
    kind: z.enum(["memory", "skill"]),
    title,
    content: z.string().trim().min(1).max(24000),
    captureIds: z.array(id).min(1).max(12),
  }),
  z.strictObject({
    action: z.literal("decide_proposal"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    decision: z.enum(["approve", "decline"]),
  }),
  z.strictObject({ action: z.literal("list_skills"), agentId: id }),
  z.strictObject({
    action: z.literal("read_skill"),
    agentId: id,
    skillId: z.string().min(1).max(150),
    projectId: id.optional(),
  }),
  z.strictObject({
    action: z.literal("apply_skill"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    skillId: z.string().min(1).max(150),
    projectId: id.optional(),
    expectedRevision: digest,
  }),
  z.strictObject({
    action: z.literal("recall_memories"),
    agentId: id,
    /** Exact ids. Either this or `query` (not both) selects what is recalled. */
    memoryIds: z.array(id).max(40).optional(),
    /** Keyword recall over this Bot's own enabled memories, best match first. */
    query: z.string().trim().min(1).max(256).optional(),
    limit: z.number().int().min(1).max(20).optional(),
  }),
  z.strictObject({ action: z.literal("preview_cleanup"), agentId: id }),
  z.strictObject({
    action: z.literal("cleanup_closed_records"),
    agentId: id,
    expectedGeneration: revision,
    expectedDigest: digest,
  }),
]);
/**
 * Shared person-level facts (Owner-only, never exposed to Viewers or to an agent directly). They
 * ride the existing `song.knowledge.request` transport; a host that predates them rejects the
 * unknown actions and the app reports the feature as unavailable.
 */
export const SongPersonFactSchema = z.strictObject({
  id,
  text: z.string().trim().min(1).max(4000),
  /** False while the Owner has paused it: no Bot is given it. */
  enabled: z.boolean(),
  revision: z.string().min(1).max(200),
  source: z.enum(["owner", "bot"]),
});
export const SongPersonMemoryRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("person_list") }),
  z.strictObject({
    action: z.literal("person_save"),
    factId: id,
    /** Null creates the fact; otherwise the revision the Owner was shown. */
    expectedRevision: z.string().min(1).max(200).nullable(),
    text: z.string().trim().min(1).max(4000),
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("person_delete"),
    factId: id,
    expectedRevision: z.string().min(1).max(200),
  }),
]);
export const SongKnowledgeSkillSchema = z.strictObject({
  id: z.string().min(1).max(150),
  projectId: id.optional(),
  name: z.string().max(100),
  revision: digest,
});
export const SongKnowledgeResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("snapshot"), snapshot: SongKnowledgeSnapshotSchema }),
  z.strictObject({ type: z.literal("binding"), binding: SongKnowledgeBindingSchema }),
  z.strictObject({ type: z.literal("capture"), capture: SongResearchCaptureSchema }),
  z.strictObject({ type: z.literal("memory"), memory: SongSpecialistMemorySchema }),
  z.strictObject({ type: z.literal("proposal"), proposal: SongLearningProposalSchema }),
  z.strictObject({ type: z.literal("skills"), skills: z.array(SongKnowledgeSkillSchema).max(256) }),
  z.strictObject({
    type: z.literal("skill"),
    skill: SongKnowledgeSkillSchema.extend({ content: z.string().max(128 * 1024) }),
  }),
  z.strictObject({ type: z.literal("context"), text: z.string().max(180000) }),
  z.strictObject({
    type: z.literal("cleanup-preview"),
    preview: SongKnowledgeCleanupPreviewSchema,
  }),
  z.strictObject({
    type: z.literal("cleanup-receipt"),
    receipt: SongKnowledgeCleanupReceiptSchema,
  }),
  z.strictObject({
    type: z.literal("person-facts"),
    facts: z.array(SongPersonFactSchema).max(40),
    limit: z.number().int().positive().max(40),
  }),
]);
/** Everything `song.knowledge.request` accepts: Bot-scoped knowledge and person-level facts. */
export const SongKnowledgeAnyRequestSchema = z.discriminatedUnion("action", [
  ...SongKnowledgeRequestSchema.options,
  ...SongPersonMemoryRequestSchema.options,
]);
export const SongKnowledgeSessionRequestSchema = z.strictObject({
  type: z.literal("song.knowledge.request"),
  requestId: z.string().min(1).max(200),
  request: SongKnowledgeAnyRequestSchema,
});
export const SongKnowledgeSessionResponseSchema = z.strictObject({
  type: z.literal("song.knowledge.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongKnowledgeResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type SongKnowledgePolicy = z.infer<typeof SongKnowledgePolicySchema>;
export type SongKnowledgeBinding = z.infer<typeof SongKnowledgeBindingSchema>;
export type SongKnowledgeOrigin = z.infer<typeof SongKnowledgeOriginSchema>;
export type SongResearchDraft = z.infer<typeof SongResearchDraftSchema>;
export type SongResearchCapture = z.infer<typeof SongResearchCaptureSchema>;
export type SongSpecialistMemory = z.infer<typeof SongSpecialistMemorySchema>;
export type SongLearningProposal = z.infer<typeof SongLearningProposalSchema>;
export type SongKnowledgeSnapshot = z.infer<typeof SongKnowledgeSnapshotSchema>;
export type SongKnowledgeRequest = z.infer<typeof SongKnowledgeRequestSchema>;
export type SongPersonFact = z.infer<typeof SongPersonFactSchema>;
export type SongPersonMemoryRequest = z.infer<typeof SongPersonMemoryRequestSchema>;
export type SongKnowledgeAnyRequest = z.infer<typeof SongKnowledgeAnyRequestSchema>;
export type SongKnowledgeResult = z.infer<typeof SongKnowledgeResultSchema>;
export type SongKnowledgeSkill = z.infer<typeof SongKnowledgeSkillSchema>;
export type SongKnowledgeCleanupPreview = z.infer<typeof SongKnowledgeCleanupPreviewSchema>;
export type SongKnowledgeCleanupReceipt = z.infer<typeof SongKnowledgeCleanupReceiptSchema>;
