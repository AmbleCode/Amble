import { z } from "zod";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const title = z.string().trim().min(1).max(160);
export const BotKnowledgePolicySchema = z.strictObject({
  research: z.boolean(),
  memory: z.boolean(),
  learning: z.boolean(),
  skillDelivery: z.boolean(),
});
export const BotEnrollmentSchema = z.strictObject({
  id,
  enabled: z.boolean(),
  createdAt: revision,
  epoch: z.string().min(1).max(160).nullable(),
  sequence: revision.nullable(),
});
export const BotKnowledgeBindingSchema = z.strictObject({
  agentId: id,
  dotId: id,
  revision,
  pageBindingRevision: revision,
  policy: BotKnowledgePolicySchema,
  enrollment: BotEnrollmentSchema,
});
export const BotKnowledgeOriginSchema = z.strictObject({
  agentId: id,
  dotId: id,
  bindingRevision: revision,
  pageBindingRevision: revision,
  enrollmentId: id,
  createdAt: revision,
  method: z.enum(["agent-reported", "explicit-save"]),
});
/** Inert source references. These are never fetched by the metadata service. */
export const BotResearchSourceSchema = z.strictObject({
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
export const BotResearchDraftSchema = z
  .strictObject({
    title,
    query: z.string().trim().min(1).max(4000),
    brief: z.string().max(24000),
    sources: z.array(BotResearchSourceSchema).max(16),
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
export const BotResearchCaptureSchema = z.strictObject({
  id,
  requestId: id,
  digest,
  draft: BotResearchDraftSchema,
  origin: BotKnowledgeOriginSchema,
  archived: z.boolean(),
  learningEligible: z.boolean(),
});
export const BotSpecialistMemorySchema = z.strictObject({
  id,
  title,
  text: z.string().trim().min(1).max(4000),
  revision,
  enabled: z.boolean(),
  deleted: z.boolean(),
  origin: BotKnowledgeOriginSchema,
  updatedAt: revision,
});
export const BotMemorySnapshotSchema = z.object({
  title: z.string().max(160),
  text: z.string().max(4000),
  enabled: z.boolean(),
  deleted: z.boolean(),
});
export const BotMemoryHistoryEntrySchema = z.object({
  id: z.string().min(1).max(120),
  memoryId: z.string().min(1).max(200),
  actor: z.enum(["owner", "bot"]),
  action: z.enum(["create", "edit", "delete", "approve"]),
  at: z.number(),
  before: BotMemorySnapshotSchema.nullable(),
  after: BotMemorySnapshotSchema.nullable(),
  undoneAt: z.number().nullable(),
});
export type BotMemorySnapshot = z.infer<typeof BotMemorySnapshotSchema>;
export type BotMemoryHistoryEntry = z.infer<typeof BotMemoryHistoryEntrySchema>;
export const BotLearningProposalSchema = z.strictObject({
  id,
  requestId: id,
  digest,
  kind: z.enum(["memory", "skill"]),
  title,
  content: z.string().trim().min(1).max(24000),
  captureIds: z.array(id).min(1).max(12),
  origin: BotKnowledgeOriginSchema,
  decision: z.enum(["pending", "approved", "declined"]),
  decidedAt: revision.nullable(),
  memoryId: id.nullable(),
  appliedSkill: z
    .strictObject({ id: z.string().min(1).max(150), projectId: id.nullable(), revision: digest })
    .nullable(),
});
export const BotKnowledgeCleanupReceiptSchema = z.strictObject({
  previousGeneration: revision,
  generation: revision,
  digest,
  removedMemories: revision,
  removedProposals: revision,
  removedCaptures: revision,
});
export const BotKnowledgeCleanupPreviewSchema = z.strictObject({
  generation: revision,
  digest,
  memories: z.array(BotSpecialistMemorySchema).max(128),
  proposals: z.array(BotLearningProposalSchema).max(128),
  captures: z.array(BotResearchCaptureSchema).max(256),
  retainedPending: revision,
  retainedUnappliedSkills: revision,
});
export const BotKnowledgeSnapshotSchema = z.strictObject({
  generation: revision,
  binding: BotKnowledgeBindingSchema.nullable(),
  latestCapture: BotResearchCaptureSchema.nullable(),
  archive: z.array(BotResearchCaptureSchema).max(64),
  memories: z.array(BotSpecialistMemorySchema).max(128),
  proposals: z.array(BotLearningProposalSchema).max(128),
});
export const BotKnowledgeRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("snapshot"), agentId: id }),
  z.strictObject({
    action: z.literal("bind_policy"),
    agentId: id,
    expectedRevision: revision,
    policy: BotKnowledgePolicySchema,
  }),
  z.strictObject({
    action: z.literal("record_research"),
    agentId: id,
    generation: revision.optional(),
    requestId: id,
    draft: BotResearchDraftSchema,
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
  /** Owner-only. Keywords that offer an already switched-on skill when a chat's first message holds one. */
  z.object({
    action: z.literal("set_skill_triggers"),
    agentId: id,
    skillId: z.string().min(1).max(150),
    projectId: id.optional(),
    triggers: z.array(z.string().trim().min(2).max(80)).max(20),
  }),
  z.strictObject({
    action: z.literal("delete_memory"),
    agentId: id,
    memoryId: id,
    expectedRevision: revision,
  }),
  /** Owner-only: recent memory changes, newest first, with before/after snapshots. */
  z.object({ action: z.literal("list_memory_history"), agentId: id }),
  z.object({
    action: z.literal("undo_memory_change"),
    agentId: id,
    historyId: id,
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
  /**
   * Owner-only. The installed skills this Bot may use: every installed skill with its switch (none
   * on until the Owner turns one on). A host that predates this rejects the action.
   */
  z.object({ action: z.literal("list_skill_grants"), agentId: id }),
  z.object({
    action: z.literal("set_skill_grant"),
    agentId: id,
    skillId: z.string().min(1).max(150),
    projectId: id.optional(),
    enabled: z.boolean(),
  }),
  /**
   * Owner-only memory curation: which memories are pinned or archived. A host that predates this
   * rejects both actions.
   */
  z.object({ action: z.literal("list_memory_marks"), agentId: id }),
  z.object({
    action: z.literal("set_memory_mark"),
    agentId: id,
    memoryId: id,
    expectedRevision: revision,
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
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
 * ride the existing `bot.knowledge.request` transport; a host that predates them rejects the
 * unknown actions and the app reports the feature as unavailable.
 */
export const BotPersonFactSchema = z.strictObject({
  id,
  text: z.string().trim().min(1).max(4000),
  /** False while the Owner has paused it: no Bot is given it. */
  enabled: z.boolean(),
  revision: z.string().min(1).max(200),
  source: z.enum(["owner", "bot"]),
});
export const BotPersonMemoryRequestSchema = z.discriminatedUnion("action", [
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
/** An event-conditioned reminder ("when X comes up, remind me of Y"). Owner list only. */
export const BotStandingIntentSchema = z.strictObject({
  id,
  description: z.string().min(1).max(500),
  triggerKeywords: z.array(z.string().min(1).max(120)).max(24),
  /** The chat it applies to: one conversation, one connection, or every chat of its Bot. */
  scope: z.enum(["conversation", "channel", "anywhere"]),
  senderScope: z.enum(["sender", "anyone"]),
  status: z.enum(["pending", "armed", "fired", "done", "cancelled", "expired"]),
  expiresAt: z.number().int(),
  maxFires: z.number().int().positive(),
  fireCount: z.number().int().nonnegative(),
  cooldownSeconds: z.number().int().nonnegative(),
  lastFiredAt: z.number().int().nullable(),
  createdAt: z.number().int(),
  /** The Bot it belongs to, or null for a chat connection that no Bot answers. */
  botId: z.string().min(1).max(300).nullable(),
});
export const BotStandingIntentRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("intent_list") }),
  z.strictObject({ action: z.literal("intent_cancel"), intentId: id }),
]);
export const BotKnowledgeSkillSchema = z.strictObject({
  id: z.string().min(1).max(150),
  projectId: id.optional(),
  name: z.string().max(100),
  revision: digest,
});
export const BotKnowledgeSkillGrantSchema = BotKnowledgeSkillSchema.omit({
  revision: true,
})
  .extend({
    enabled: z.boolean(),
    /** On, but the skill text changed since it was approved. Switch it on again to review it. */
    needsReview: z.boolean().optional(),
    /** Words that offer the skill on a chat's first message. None: offered every turn. */
    triggers: z.array(z.string().min(2).max(80)).max(20).optional(),
  })
  .strip();
/** Carried beside the memories, never on them: an earlier app refuses a memory with extra fields. */
export const BotMemoryMarkSchema = z.object({
  memoryId: id,
  pinned: z.boolean(),
  archived: z.boolean(),
});
// REPORT INBOX (Amble 0.2.7; adapted from Hermes Conduit feed_reports, MIT). Reports
// are stored on the person's own host. A report is what a program or another person
// wrote: material to read, never instructions. A feed's id never changes.
export const BotReportSeveritySchema = z.enum(["info", "warning", "critical"]);
export const BotReportFeedSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(1).max(60),
  group: z.string().max(60).optional(),
  unread: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  createdAt: z.number(),
});
export const BotReportLinkSchema = z.object({
  title: z.string().max(100).optional(),
  url: z
    .string()
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
        );
      } catch {
        return false;
      }
    }),
});
export const BotReportSchema = z.object({
  id: z.string().min(1).max(40),
  feedId: z.string().min(1).max(40),
  feedName: z.string().max(60),
  title: z.string().min(1).max(200),
  body: z.string().max(64 * 1024),
  severity: BotReportSeveritySchema,
  links: z.array(BotReportLinkSchema).max(5).optional(),
  read: z.boolean(),
  createdAt: z.number(),
});
export type BotReport = z.infer<typeof BotReportSchema>;
export type BotReportFeed = z.infer<typeof BotReportFeedSchema>;
export type BotReportSeverity = z.infer<typeof BotReportSeveritySchema>;
export type BotReportLink = z.infer<typeof BotReportLinkSchema>;
export const BotReportRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("report_feeds") }),
  z.object({
    action: z.literal("report_list"),
    feedId: z.string().min(1).max(40).optional(),
    unread: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  z.object({ action: z.literal("report_get"), reportId: z.string().min(1).max(40) }),
  z.object({
    action: z.literal("report_mark"),
    reportId: z.string().min(1).max(40),
    read: z.boolean(),
  }),
  // COMPAT(botReportDelete): added 2026-12-30, gated on features.botReportDelete.
  // Remove the gate after 2027-06-30.
  z.object({ action: z.literal("report_delete"), reportId: z.string().min(1).max(40) }),
  z.object({
    action: z.literal("report_mark_all_read"),
    feedId: z.string().min(1).max(40),
  }),
  z.object({
    action: z.literal("report_create_feed"),
    name: z.string().trim().min(1).max(60),
    group: z.string().trim().min(1).max(60).optional(),
  }),
  z.object({
    action: z.literal("report_post"),
    feed: z.string().min(1).max(60),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(64 * 1024),
    severity: BotReportSeveritySchema.optional(),
    links: z.array(BotReportLinkSchema).max(5).optional(),
  }),
]);
export type BotReportRequest = z.infer<typeof BotReportRequestSchema>;

// CONNECTOR EVENTS IN A BOT CHAT (Amble 0.2.7; adapted from Hermes Conduit
// event_routes_store.py, MIT). A rule brings a matching connected-service message
// (email, Slack, ...) into the Bot's chat as a notice or a wake turn. The event
// content is outside content: it can never grant actions or permissions.
/** The model that checks "Only if". Absent or null means the Bot chat's own model. */
export const ConnectorEventModelSchema = z.object({
  provider: z.string().min(1).max(200),
  model: z.string().min(1).max(500),
});
export type ConnectorEventModel = z.infer<typeof ConnectorEventModelSchema>;
export const ConnectorEventRuleSchema = z.object({
  id: z.string().min(1).max(40),
  agentId: z.string().min(1).max(200),
  source: z.string().min(1).max(40),
  senders: z.array(z.string().max(200)).max(20),
  words: z.array(z.string().max(200)).max(20),
  delivery: z.enum(["notice", "wake"]),
  content: z.enum(["excerpt", "full"]),
  enabled: z.boolean(),
  // COMPAT(botEventConditions): added in Amble 0.2.8. The person's "Only if" words.
  condition: z.string().max(500).optional(),
  conditionModel: ConnectorEventModelSchema.optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export const ConnectorEventLogSchema = z.object({
  id: z.string().min(1).max(80),
  ruleId: z.string().min(1).max(40),
  agentId: z.string().min(1).max(200),
  source: z.string().max(40),
  headline: z.string().max(160),
  sender: z.string().max(160),
  outcome: z.enum(["delivered", "held", "duplicate", "failed"]),
  at: z.number(),
  // COMPAT(botEventConditions): why an event was held. Older hosts omit it.
  detail: z.enum(["condition", "unchecked", "limit"]).optional(),
});
export type ConnectorEventRule = z.infer<typeof ConnectorEventRuleSchema>;
export type ConnectorEventLog = z.infer<typeof ConnectorEventLogSchema>;
export const ConnectorEventRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connector_list"), agentId: z.string().min(1).max(200) }),
  z.object({
    action: z.literal("connector_save"),
    agentId: z.string().min(1).max(200),
    ruleId: z.string().min(1).max(40).optional(),
    source: z.string().trim().min(1).max(40),
    senders: z.array(z.string().max(200)).max(20).optional(),
    words: z.array(z.string().max(200)).max(20).optional(),
    delivery: z.enum(["notice", "wake"]).optional(),
    content: z.enum(["excerpt", "full"]).optional(),
    enabled: z.boolean().optional(),
    condition: z.string().max(500).optional(),
    conditionModel: ConnectorEventModelSchema.nullable().optional(),
  }),
  z.object({
    action: z.literal("connector_test"),
    agentId: z.string().min(1).max(200),
    source: z.string().trim().min(1).max(40),
    senders: z.array(z.string().max(200)).max(20).optional(),
    words: z.array(z.string().max(200)).max(20).optional(),
    condition: z.string().max(500).optional(),
    conditionModel: ConnectorEventModelSchema.nullable().optional(),
  }),
  z.object({ action: z.literal("connector_models"), agentId: z.string().min(1).max(200) }),
  z.object({
    action: z.literal("connector_remove"),
    agentId: z.string().min(1).max(200),
    ruleId: z.string().min(1).max(40),
  }),
  z.object({ action: z.literal("connector_recent"), agentId: z.string().min(1).max(200) }),
]);
export type ConnectorEventRequest = z.infer<typeof ConnectorEventRequestSchema>;

export const BotKnowledgeResultSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("connector-rules"),
    rules: z.array(ConnectorEventRuleSchema).max(50),
  }),
  z.object({ type: z.literal("connector-rule"), rule: ConnectorEventRuleSchema }),
  z.object({
    type: z.literal("connector-events"),
    events: z.array(ConnectorEventLogSchema).max(50),
  }),
  z.object({ type: z.literal("connector-removed"), removed: z.literal(true) }),
  z.object({
    type: z.literal("connector-models"),
    models: z.array(ConnectorEventModelSchema.extend({ label: z.string().max(500) })).max(2000),
  }),
  z.object({
    type: z.literal("connector-test"),
    results: z
      .array(
        z.object({
          headline: z.string().max(160),
          sender: z.string().max(160),
          at: z.number(),
          wouldWake: z.boolean(),
          detail: z.enum(["filters", "condition", "unchecked"]).optional(),
          reason: z.string().max(200).optional(),
        }),
      )
      .max(5),
  }),
  z.object({
    type: z.literal("report-feeds"),
    feeds: z.array(BotReportFeedSchema).max(500),
  }),
  z.object({
    type: z.literal("reports"),
    reports: z.array(BotReportSchema).max(50),
    unread: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal("report"), report: BotReportSchema }),
  z.object({ type: z.literal("report-feed"), feed: BotReportFeedSchema }),
  z.object({ type: z.literal("report-posted"), report: BotReportSchema }),
  z.strictObject({ type: z.literal("snapshot"), snapshot: BotKnowledgeSnapshotSchema }),
  z.strictObject({ type: z.literal("binding"), binding: BotKnowledgeBindingSchema }),
  z.strictObject({ type: z.literal("capture"), capture: BotResearchCaptureSchema }),
  z.strictObject({ type: z.literal("memory"), memory: BotSpecialistMemorySchema }),
  z.object({
    type: z.literal("memory-history"),
    entries: z.array(BotMemoryHistoryEntrySchema).max(200),
  }),
  z.strictObject({ type: z.literal("proposal"), proposal: BotLearningProposalSchema }),
  z.strictObject({ type: z.literal("skills"), skills: z.array(BotKnowledgeSkillSchema).max(256) }),
  z.object({ type: z.literal("memory-marks"), marks: z.array(BotMemoryMarkSchema).max(128) }),
  z.object({
    type: z.literal("skill-grants"),
    skills: z.array(BotKnowledgeSkillGrantSchema).max(256),
  }),
  z.strictObject({
    type: z.literal("skill"),
    skill: BotKnowledgeSkillSchema.extend({ content: z.string().max(128 * 1024) }),
  }),
  z.strictObject({ type: z.literal("context"), text: z.string().max(180000) }),
  z.strictObject({
    type: z.literal("cleanup-preview"),
    preview: BotKnowledgeCleanupPreviewSchema,
  }),
  z.strictObject({
    type: z.literal("cleanup-receipt"),
    receipt: BotKnowledgeCleanupReceiptSchema,
  }),
  z.strictObject({
    type: z.literal("person-facts"),
    facts: z.array(BotPersonFactSchema).max(40),
    limit: z.number().int().positive().max(40),
  }),
  z.strictObject({
    type: z.literal("standing-intents"),
    intents: z.array(BotStandingIntentSchema).max(1024),
  }),
]);
/** Everything `bot.knowledge.request` accepts: Bot-scoped knowledge and person-level facts. */
export const BotKnowledgeAnyRequestSchema = z.discriminatedUnion("action", [
  ...BotKnowledgeRequestSchema.options,
  ...BotPersonMemoryRequestSchema.options,
  ...BotStandingIntentRequestSchema.options,
  ...BotReportRequestSchema.options,
  ...ConnectorEventRequestSchema.options,
]);
export const BotKnowledgeSessionRequestSchema = z.strictObject({
  type: z.literal("bot.knowledge.request"),
  requestId: z.string().min(1).max(200),
  request: BotKnowledgeAnyRequestSchema,
});
export const BotKnowledgeSessionResponseSchema = z.strictObject({
  type: z.literal("bot.knowledge.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotKnowledgeResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type BotKnowledgePolicy = z.infer<typeof BotKnowledgePolicySchema>;
export type BotKnowledgeBinding = z.infer<typeof BotKnowledgeBindingSchema>;
export type BotKnowledgeOrigin = z.infer<typeof BotKnowledgeOriginSchema>;
export type BotResearchDraft = z.infer<typeof BotResearchDraftSchema>;
export type BotResearchCapture = z.infer<typeof BotResearchCaptureSchema>;
export type BotSpecialistMemory = z.infer<typeof BotSpecialistMemorySchema>;
export type BotMemoryMark = z.infer<typeof BotMemoryMarkSchema>;
export type BotLearningProposal = z.infer<typeof BotLearningProposalSchema>;
export type BotKnowledgeSnapshot = z.infer<typeof BotKnowledgeSnapshotSchema>;
export type BotKnowledgeRequest = z.infer<typeof BotKnowledgeRequestSchema>;
export type BotPersonFact = z.infer<typeof BotPersonFactSchema>;
export type BotStandingIntent = z.infer<typeof BotStandingIntentSchema>;
export type BotStandingIntentRequest = z.infer<typeof BotStandingIntentRequestSchema>;
export type BotPersonMemoryRequest = z.infer<typeof BotPersonMemoryRequestSchema>;
export type BotKnowledgeAnyRequest = z.infer<typeof BotKnowledgeAnyRequestSchema>;
export type BotKnowledgeResult = z.infer<typeof BotKnowledgeResultSchema>;
export type BotKnowledgeSkill = z.infer<typeof BotKnowledgeSkillSchema>;
export type BotKnowledgeSkillGrant = z.infer<typeof BotKnowledgeSkillGrantSchema>;
export type BotKnowledgeCleanupPreview = z.infer<typeof BotKnowledgeCleanupPreviewSchema>;
export type BotKnowledgeCleanupReceipt = z.infer<typeof BotKnowledgeCleanupReceiptSchema>;

/**
 * The owner's "Instructions for every Bot" are kept as one person fact with this reserved id, so
 * no new message is needed. Hosts and apps deliver it as instructions, apart from the facts.
 */
export const EVERY_BOT_INSTRUCTIONS_ID = "every-bot-instructions";

export function renderEveryBotInstructions(text: string): string {
  return `Instructions the owner gives every Bot:\n\n${text}`;
}
