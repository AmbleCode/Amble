import { z } from "zod";
import { MemoryProposalSchema, type MemoryChangePorts } from "./memory-contracts.js";
import {
  LessonEvidenceSchema,
  ProjectLessonSchema,
  ProjectLessonsInputSchema,
} from "@getpaseo/protocol/project-lessons";
export { LessonEvidenceSchema, ProjectLessonSchema };
export const ProjectLessonsRequestSchema = ProjectLessonsInputSchema;
export type LessonEvidence = z.infer<typeof LessonEvidenceSchema>;
export type ProjectLesson = z.infer<typeof ProjectLessonSchema>;
export const ProjectLessonsStateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  lessons: z.array(ProjectLessonSchema).max(128),
  memoryProposals: z.array(MemoryProposalSchema).max(128).optional(),
});
export type ProjectLessonsState = z.infer<typeof ProjectLessonsStateSchema>;
export interface ProjectLessonsAccess {
  projectId: string;
  actor: "owner" | "agent";
  authorize(): Promise<boolean>;
}
export interface LessonMemoryDecision {
  id: string;
  title: string;
  text: string;
  revision: string;
  recall: boolean;
}
export interface LessonMemorySnapshot {
  revision: string;
  enabled: boolean;
  decisions: LessonMemoryDecision[];
}
export interface ProjectLessonsPorts {
  memoryChanges?: MemoryChangePorts;
  load(projectId: string): Promise<unknown | null>;
  save(projectId: string, state: ProjectLessonsState, expectedRevision: number): Promise<void>;
  /** Only the explicit current-project selection owner may resolve eligible message/check evidence. */
  readEvidence(
    access: ProjectLessonsAccess,
    selected: LessonEvidence,
  ): Promise<LessonEvidence | null>;
  readMemory(access: ProjectLessonsAccess): Promise<LessonMemorySnapshot>;
  /** Existing Memory save owner: revision guarded, explicit reviewed save, preserves origin/drafts.
   * Recheck selected evidence/consent at its existing authorizeWrite boundary before mutation. */
  saveDecision(
    access: ProjectLessonsAccess,
    input: {
      id: string;
      title: string;
      text: string;
      evidence: LessonEvidence[];
      disableDecisionIds: string[];
      replaceDecisionId?: string;
    },
    expectedMemoryRevision: string,
  ): Promise<LessonMemoryDecision>;
  /** Existing Memory save owner atomically disables normal recall too; never erases provenance. */
  disableDecisions(
    access: ProjectLessonsAccess,
    ids: string[],
    expectedMemoryRevision: string,
  ): Promise<void>;
  now?(): number;
  newId?(): string;
}
export interface ProjectLessonView extends ProjectLesson {
  freshness: "current" | "stale";
  suggestedDecisionId: string | null;
  currentConflicts: string[];
}
