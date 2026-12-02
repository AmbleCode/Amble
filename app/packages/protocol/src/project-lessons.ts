import { z } from "zod";

const id = z.string().min(1).max(200);
export const LessonEvidenceSchema = z.strictObject({
  id,
  projectId: id,
  conversationId: id.nullable(),
  provider: id.nullable(),
  messageId: id.nullable(),
  revision: id,
  sourceRevision: id.nullable(),
  resultRevision: id.nullable(),
  kind: z.enum(["user-correction", "assistant-message", "verification"]),
});
export const ProjectLessonSchema = z.strictObject({
  id,
  projectId: id,
  revision: z.number().int().positive(),
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(4000),
  applicability: z.string().trim().min(1).max(1000),
  evidence: z.array(LessonEvidenceSchema).min(1).max(8),
  status: z.enum(["proposed", "reviewed", "rejected", "superseded", "withdrawn"]),
  createdAt: z.string().datetime(),
  reviewedAt: z.string().datetime().nullable(),
  decisionId: id.nullable(),
  decisionRevision: id.nullable(),
  conflicts: z.array(id).max(40),
  supersedes: id.nullable(),
  supersededBy: id.nullable(),
});
export const ProjectLessonsInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list") }),
  z.strictObject({
    action: z.literal("propose"),
    title: z.string().trim().min(1).max(120),
    text: z.string().trim().min(1).max(4000),
    applicability: z.string().trim().min(1).max(1000),
    evidence: z.array(LessonEvidenceSchema).min(1).max(8),
  }),
  z.strictObject({
    action: z.literal("review"),
    id,
    expectedRevision: z.number().int().positive(),
    outcome: z.enum(["accept", "reject"]),
    acknowledgedConflicts: z.array(id).max(40),
    supersedes: id.optional(),
  }),
  z.strictObject({
    action: z.literal("withdraw"),
    id,
    expectedRevision: z.number().int().positive(),
  }),
  z.strictObject({ action: z.literal("recall"), ids: z.array(id).min(1).max(8) }),
]);
export const ProjectLessonsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("lessons"),
    lessons: z
      .array(
        ProjectLessonSchema.extend({
          freshness: z.enum(["current", "stale"]),
          suggestedDecisionId: id.nullable(),
          currentConflicts: z.array(id).max(40),
        }),
      )
      .max(128),
    memoryEnabled: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("proposed"),
    lesson: ProjectLessonSchema,
    suggestedDecisionId: id.nullable(),
  }),
  z.strictObject({ type: z.literal("reviewed"), lesson: ProjectLessonSchema }),
  z.strictObject({ type: z.literal("withdrawn"), lesson: ProjectLessonSchema }),
  z.strictObject({
    type: z.literal("recall"),
    lessons: z.array(ProjectLessonSchema).max(8),
    text: z.string().max(65536),
  }),
]);
export type ProjectLessonsInput = z.infer<typeof ProjectLessonsInputSchema>;
export type ProjectLessonsResult = z.infer<typeof ProjectLessonsResultSchema>;
