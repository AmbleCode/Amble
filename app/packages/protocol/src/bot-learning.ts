import { z } from "zod";

const id = z.string().min(1).max(120);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().safe().nonnegative();
/** Canonical portable relative path. Never normalize an untrusted path into a different file. */
export const BotSkillFilePathSchema = z
  .string()
  .min(1)
  .max(240)
  .regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/);
function plainText(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if ((code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127) return false;
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++i);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return new TextEncoder().encode(value).byteLength <= 24000;
}
export const BotSkillFileDraftSchema = z.strictObject({
  path: BotSkillFilePathSchema,
  content: z.string().max(24000).refine(plainText),
});
export const BotSkillFileSchema = BotSkillFileDraftSchema.extend({ digest });
export const BotSkillPublicationPreviewSchema = z.strictObject({
  proposalId: id,
  proposalDigest: digest,
  name: z.string().min(1).max(160),
  files: z.array(BotSkillFileSchema).min(1).max(9),
  bundleDigest: digest,
});
export const BotLearningModelSchema = z.strictObject({
  provider: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(240),
});
export const BotLearningConfigurationSchema = z.strictObject({
  dotId: id,
  revision,
  learningAgentId: id.nullable(),
  model: BotLearningModelSchema.nullable(),
  scheduleId: id.nullable(),
});
export const BotPublishedSkillSchema = z.strictObject({
  id,
  dotId: id,
  proposalId: id,
  proposalDigest: digest,
  name: z.string().trim().min(1).max(160),
  content: z.string().trim().min(1).max(24000),
  digest,
  publishedAt: revision,
  withdrawn: z.boolean(),
  // COMPAT: absent/empty companions retain the original SKILL.md-only digest and snapshots.
  files: z.array(BotSkillFileSchema).max(8).optional(),
});
export const BotSkillDeliverySnapshotSchema = z.strictObject({
  id,
  agentId: id,
  dotId: id,
  bindingRevision: revision,
  pageBindingRevision: revision,
  skills: z.array(BotPublishedSkillSchema).max(64),
  digest,
  createdAt: revision,
});
export const BotLearningRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status"), agentId: id }),
  z.strictObject({
    action: z.literal("configure"),
    agentId: id,
    expectedRevision: revision,
    learningAgentId: id.nullable(),
    model: BotLearningModelSchema.nullable(),
    scheduleId: id.nullable(),
  }),
  z.strictObject({
    action: z.literal("publish"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    files: z.array(BotSkillFileDraftSchema).max(8).optional(),
    expectedBundleDigest: digest.optional(),
  }),
  z.strictObject({
    action: z.literal("preview_publication"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    files: z.array(BotSkillFileDraftSchema).max(8).optional(),
  }),
  z.strictObject({
    action: z.literal("withdraw"),
    agentId: id,
    skillId: id,
    expectedDigest: digest,
  }),
  z.strictObject({ action: z.literal("prepare_delivery"), agentId: id }),
  z.strictObject({ action: z.literal("load_skill"), agentId: id, snapshotId: id, skillId: id }),
  z.strictObject({
    action: z.literal("read_skill_file"),
    agentId: id,
    snapshotId: id,
    skillId: id,
    path: BotSkillFilePathSchema,
  }),
]);
export const BotLearningResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("status"),
    configuration: BotLearningConfigurationSchema,
    skills: z.array(BotPublishedSkillSchema).max(64),
    schedule: z
      .strictObject({ id, enabled: z.boolean(), nextRunAt: z.string().nullable() })
      .nullable(),
  }),
  z.strictObject({
    type: z.literal("configuration"),
    configuration: BotLearningConfigurationSchema,
  }),
  z.strictObject({ type: z.literal("published"), skill: BotPublishedSkillSchema }),
  z.strictObject({
    type: z.literal("publication-preview"),
    preview: BotSkillPublicationPreviewSchema,
  }),
  z.strictObject({
    type: z.literal("delivery"),
    snapshot: BotSkillDeliverySnapshotSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("skill"), snapshotId: id, skill: BotPublishedSkillSchema }),
  z.strictObject({
    type: z.literal("file"),
    snapshotId: id,
    skillId: id,
    path: BotSkillFilePathSchema,
    content: z.string().max(24000),
    digest,
  }),
]);
export const BotLearningSessionRequestSchema = z.strictObject({
  type: z.literal("song.learning.request"),
  requestId: z.string().min(1).max(200),
  request: BotLearningRequestSchema,
});
export const BotLearningSessionResponseSchema = z.strictObject({
  type: z.literal("song.learning.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: BotLearningResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type BotLearningModel = z.infer<typeof BotLearningModelSchema>;
export type BotSkillFileDraft = z.infer<typeof BotSkillFileDraftSchema>;
export type BotSkillFile = z.infer<typeof BotSkillFileSchema>;
export type BotSkillPublicationPreview = z.infer<typeof BotSkillPublicationPreviewSchema>;
export type BotLearningConfiguration = z.infer<typeof BotLearningConfigurationSchema>;
export type BotPublishedSkill = z.infer<typeof BotPublishedSkillSchema>;
export type BotSkillDeliverySnapshot = z.infer<typeof BotSkillDeliverySnapshotSchema>;
export type BotLearningRequest = z.infer<typeof BotLearningRequestSchema>;
export type BotLearningResult = z.infer<typeof BotLearningResultSchema>;
