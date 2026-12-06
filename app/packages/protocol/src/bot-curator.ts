import { z } from "zod";

/**
 * ADR-0319: deterministic Bot skill curator. A skill is stale after 14 unchanged days and offered
 * for archival after 30. The curator never deletes: it submits `archive` proposals through the
 * reviewed skill authoring owner, and an archived skill keeps the prior content for restore.
 */
export const BOT_CURATOR_STALE_DAYS = 14;
export const BOT_CURATOR_ARCHIVE_DAYS = 30;

export const BotCuratorSettingsSchema = z.strictObject({
  enabled: z.boolean(),
  staleDays: z.number().int().positive(),
  archiveDays: z.number().int().positive(),
});

export const BotCuratorCandidateSchema = z.strictObject({
  skillName: z.string().min(1).max(100),
  scope: z.enum(["project", "user"]),
  projectId: z.string().max(150),
  origin: z.enum(["learn", "refine", "curator", "agent", "owner", "imported"]),
  pinned: z.boolean(),
  scheduled: z.boolean(),
  ageDays: z.number().nonnegative(),
  state: z.enum(["stale", "archive"]),
});

export const BotCuratorSkipReasonSchema = z.enum([
  "not_agent_created",
  "pinned",
  "scheduled",
  "already_proposed",
]);

const SkillName = z.string().min(1).max(100);
const ProjectId = z.string().max(150);

export const BotCuratorRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("get_settings") }),
  z.strictObject({ action: z.literal("save_settings"), enabled: z.boolean() }),
  z.strictObject({ action: z.literal("preview") }),
  z.strictObject({ action: z.literal("run") }),
  z.strictObject({
    action: z.literal("pin"),
    skillName: SkillName,
    projectId: ProjectId,
    scope: z.enum(["project", "user"]),
  }),
  z.strictObject({
    action: z.literal("unpin"),
    skillName: SkillName,
    projectId: ProjectId,
    scope: z.enum(["project", "user"]),
  }),
  z.strictObject({ action: z.literal("list_archived") }),
  z.strictObject({
    action: z.literal("request_restore"),
    proposalId: z.string().min(1).max(100),
  }),
]);

export const BotCuratorProposalSchema = z.strictObject({
  skillName: z.string().min(1).max(100),
  projectId: z.string().max(150),
  proposalId: z.string().min(1).max(100),
});

export const BotCuratorArchivedSchema = z.strictObject({
  proposalId: z.string().min(1).max(100),
  skillName: z.string().min(1).max(100),
  projectId: z.string().max(150),
  archivedAt: z.number(),
});

export const BotCuratorResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("settings"), settings: BotCuratorSettingsSchema }),
  z.strictObject({
    type: z.literal("preview"),
    settings: BotCuratorSettingsSchema,
    candidates: z.array(BotCuratorCandidateSchema).max(64),
    skipped: z
      .array(
        z.strictObject({
          skillName: z.string().max(100),
          reason: BotCuratorSkipReasonSchema,
        }),
      )
      .max(200),
  }),
  z.strictObject({
    type: z.literal("run"),
    proposed: z.array(BotCuratorProposalSchema).max(32),
    skipped: z.number().int().nonnegative(),
  }),
  z.strictObject({
    type: z.literal("pin"),
    pinned: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("archived"),
    items: z.array(BotCuratorArchivedSchema).max(100),
  }),
  z.strictObject({
    type: z.literal("restore_requested"),
    proposalId: z.string().min(1).max(100),
  }),
]);

export const BotCuratorErrorSchema = z.enum([
  "SONG_BOT_CURATOR_DENIED",
  "SONG_BOT_CURATOR_INVALID",
  "SONG_BOT_CURATOR_UNAVAILABLE",
  "SONG_BOT_CURATOR_NOT_FOUND",
]);

export const BotCuratorSessionRequestSchema = z.strictObject({
  type: z.literal("song.bot-curator.request"),
  requestId: z.string().min(1).max(200),
  request: BotCuratorRequestSchema,
});

export const BotCuratorSessionResponseSchema = z.strictObject({
  type: z.literal("song.bot-curator.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotCuratorResultSchema.nullable(),
    error: BotCuratorErrorSchema.nullable(),
  }),
});

export type BotCuratorSettings = z.infer<typeof BotCuratorSettingsSchema>;
export type BotCuratorCandidate = z.infer<typeof BotCuratorCandidateSchema>;
export type BotCuratorRequest = z.infer<typeof BotCuratorRequestSchema>;
export type BotCuratorResult = z.infer<typeof BotCuratorResultSchema>;
export type BotCuratorProposal = z.infer<typeof BotCuratorProposalSchema>;
export type BotCuratorArchived = z.infer<typeof BotCuratorArchivedSchema>;
