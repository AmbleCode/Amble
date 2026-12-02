import { z } from "zod";

const id = z.string().min(1).max(120);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const revision = z.number().int().safe().nonnegative();
/** Canonical portable relative path. Never normalize an untrusted path into a different file. */
export const SongSkillFilePathSchema = z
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
export const SongSkillFileDraftSchema = z.strictObject({
  path: SongSkillFilePathSchema,
  content: z.string().max(24000).refine(plainText),
});
export const SongSkillFileSchema = SongSkillFileDraftSchema.extend({ digest });
export const SongSkillPublicationPreviewSchema = z.strictObject({
  proposalId: id,
  proposalDigest: digest,
  name: z.string().min(1).max(160),
  files: z.array(SongSkillFileSchema).min(1).max(9),
  bundleDigest: digest,
});
export const SongLearningModelSchema = z.strictObject({
  provider: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(240),
});
export const SongLearningConfigurationSchema = z.strictObject({
  dotId: id,
  revision,
  learningAgentId: id.nullable(),
  model: SongLearningModelSchema.nullable(),
  scheduleId: id.nullable(),
});
export const SongPublishedSkillSchema = z.strictObject({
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
  files: z.array(SongSkillFileSchema).max(8).optional(),
});
export const SongSkillDeliverySnapshotSchema = z.strictObject({
  id,
  agentId: id,
  dotId: id,
  bindingRevision: revision,
  pageBindingRevision: revision,
  skills: z.array(SongPublishedSkillSchema).max(64),
  digest,
  createdAt: revision,
});
export const SongLearningRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status"), agentId: id }),
  z.strictObject({
    action: z.literal("configure"),
    agentId: id,
    expectedRevision: revision,
    learningAgentId: id.nullable(),
    model: SongLearningModelSchema.nullable(),
    scheduleId: id.nullable(),
  }),
  z.strictObject({
    action: z.literal("publish"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    files: z.array(SongSkillFileDraftSchema).max(8).optional(),
    expectedBundleDigest: digest.optional(),
  }),
  z.strictObject({
    action: z.literal("preview_publication"),
    agentId: id,
    proposalId: id,
    expectedDigest: digest,
    files: z.array(SongSkillFileDraftSchema).max(8).optional(),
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
    path: SongSkillFilePathSchema,
  }),
]);
export const SongLearningResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("status"),
    configuration: SongLearningConfigurationSchema,
    skills: z.array(SongPublishedSkillSchema).max(64),
    schedule: z
      .strictObject({ id, enabled: z.boolean(), nextRunAt: z.string().nullable() })
      .nullable(),
  }),
  z.strictObject({
    type: z.literal("configuration"),
    configuration: SongLearningConfigurationSchema,
  }),
  z.strictObject({ type: z.literal("published"), skill: SongPublishedSkillSchema }),
  z.strictObject({
    type: z.literal("publication-preview"),
    preview: SongSkillPublicationPreviewSchema,
  }),
  z.strictObject({
    type: z.literal("delivery"),
    snapshot: SongSkillDeliverySnapshotSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("skill"), snapshotId: id, skill: SongPublishedSkillSchema }),
  z.strictObject({
    type: z.literal("file"),
    snapshotId: id,
    skillId: id,
    path: SongSkillFilePathSchema,
    content: z.string().max(24000),
    digest,
  }),
]);
export const SongLearningSessionRequestSchema = z.strictObject({
  type: z.literal("song.learning.request"),
  requestId: z.string().min(1).max(200),
  request: SongLearningRequestSchema,
});
export const SongLearningSessionResponseSchema = z.strictObject({
  type: z.literal("song.learning.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(200),
    result: SongLearningResultSchema.nullable(),
    error: z.string().max(160).nullable(),
  }),
});
export type SongLearningModel = z.infer<typeof SongLearningModelSchema>;
export type SongSkillFileDraft = z.infer<typeof SongSkillFileDraftSchema>;
export type SongSkillFile = z.infer<typeof SongSkillFileSchema>;
export type SongSkillPublicationPreview = z.infer<typeof SongSkillPublicationPreviewSchema>;
export type SongLearningConfiguration = z.infer<typeof SongLearningConfigurationSchema>;
export type SongPublishedSkill = z.infer<typeof SongPublishedSkillSchema>;
export type SongSkillDeliverySnapshot = z.infer<typeof SongSkillDeliverySnapshotSchema>;
export type SongLearningRequest = z.infer<typeof SongLearningRequestSchema>;
export type SongLearningResult = z.infer<typeof SongLearningResultSchema>;
