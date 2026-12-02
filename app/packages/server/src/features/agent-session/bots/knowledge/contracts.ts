import { z } from "zod";
import {
  SongKnowledgeBindingSchema,
  SongResearchCaptureSchema,
  SongSpecialistMemorySchema,
  SongLearningProposalSchema,
  SongKnowledgeCleanupReceiptSchema,
  type SongKnowledgeSkill,
  type SongKnowledgePolicy,
} from "@getpaseo/protocol/song-knowledge";

/** Created by authenticated host composition, never from request or tool data. */
export interface BotsKnowledgeAccess {
  ownerId: string;
  actor: "owner" | "agent";
  agentId?: string;
  authorize(): Promise<boolean>;
  authorizeAgent?(agentId: string): Promise<boolean>;
}
export interface BotsKnowledgePageBinding {
  agentId: string;
  dotId: string;
  revision: number;
  spaceIds: string[];
}
export const BotsKnowledgeStateSchema = z.strictObject({
  generation: z.number().int().safe().nonnegative().default(0),
  lastCleanup: SongKnowledgeCleanupReceiptSchema.nullable().default(null),
  version: z.literal(1),
  bindings: z.array(SongKnowledgeBindingSchema).max(512),
  captures: z.array(SongResearchCaptureSchema).max(256),
  memories: z.array(SongSpecialistMemorySchema).max(128),
  proposals: z.array(SongLearningProposalSchema).max(128),
});
export type BotsKnowledgeState = z.infer<typeof BotsKnowledgeStateSchema>;
export interface BotsKnowledgePersistence {
  load(ownerId: string): Promise<unknown | null>;
  /** One service owns this atomic writer; malformed bytes must never be reset. */
  save(ownerId: string, state: BotsKnowledgeState): Promise<void>;
}
export interface BotsKnowledgeSkills {
  /** Implement through the existing skills catalog and its current project authorization. */
  list(access: BotsKnowledgeAccess, agentId: string): Promise<SongKnowledgeSkill[]>;
  read(
    access: BotsKnowledgeAccess,
    agentId: string,
    id: string,
    projectId?: string,
  ): Promise<(SongKnowledgeSkill & { content: string; editable: boolean }) | null>;
  save(
    access: BotsKnowledgeAccess,
    agentId: string,
    id: string,
    content: string,
    expectedRevision: string,
    projectId?: string,
  ): Promise<{ status: "saved" | "conflict"; revision: string | null }>;
}
export interface BotsKnowledgePorts {
  /** Host-private frozen channel policy; null never grants private-channel authority. */
  agentCeiling?(
    agentId: string,
  ): Promise<{ dotId: string; spaceIds: string[]; policy: SongKnowledgePolicy } | null>;
  persistence: BotsKnowledgePersistence;
  /** Trusted runtime owner synchronously retires in-flight work before policy/generation changes. */
  invalidateAgent?(agentId: string): void;
  /** Must resolve the current host-owned page grant. Empty/revoked grants return null. */
  resolveBinding(
    access: BotsKnowledgeAccess,
    agentId: string,
  ): Promise<BotsKnowledgePageBinding | null>;
  /** Enrollment is enabled only for a new, empty canonical thread; no stamp means no enrollment. */
  readThreadStamp?(
    access: BotsKnowledgeAccess,
    agentId: string,
  ): Promise<{ epoch: string; sequence: number }>;
  skills?: BotsKnowledgeSkills;
  /** Canonical host learning configuration plus current source-page grant. No model can self-enroll. */
  canDistill?(
    access: BotsKnowledgeAccess,
    learningAgentId: string,
    dotId: string,
    sourceAgentId: string,
    sourcePageBindingRevision: number,
  ): Promise<boolean>;
  now?: () => number;
  newId?: () => string;
}
export type BotsKnowledgeFailure =
  | "SONG_KNOWLEDGE_DENIED"
  | "SONG_KNOWLEDGE_INVALID"
  | "SONG_KNOWLEDGE_CONFLICT"
  | "SONG_KNOWLEDGE_NOT_FOUND"
  | "SONG_KNOWLEDGE_LIMIT"
  | "SONG_KNOWLEDGE_CANCELLED"
  | "SONG_KNOWLEDGE_UNAVAILABLE"
  | "SONG_KNOWLEDGE_REVIEW_CHANGED"
  | "SONG_KNOWLEDGE_NOT_ENROLLED"
  | "SONG_KNOWLEDGE_SKILLS_UNAVAILABLE"
  | "SONG_KNOWLEDGE_RETIRED"
  | "SONG_KNOWLEDGE_ENROLLMENT_UNAVAILABLE";
/**
 * Why a `SONG_KNOWLEDGE_LIMIT` refusal happened. The wire code stays `SONG_KNOWLEDGE_LIMIT` so earlier
 * clients still treat it as a known rejection; tools report the reason and a plain next step.
 */
export type BotsKnowledgeLimitReason = "pending_cap" | "run_cap";
export class BotsKnowledgeError extends Error {
  constructor(
    readonly code: BotsKnowledgeFailure,
    readonly reason?: BotsKnowledgeLimitReason,
  ) {
    super(code);
    this.name = "SongKnowledgeError";
  }
}
