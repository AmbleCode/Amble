import { z } from "zod";
import type { BotsMemoryMarksPersistence } from "./memory-marks.js";
import type { BotsSkillGrantsPersistence } from "./skill-grants.js";
import type { BotsPlaybooksPersistence } from "./playbooks.js";
import type { BotsMemoryHistoryPersistence } from "./memory-history.js";
import {
  BotKnowledgeBindingSchema,
  BotResearchCaptureSchema,
  BotSpecialistMemorySchema,
  BotLearningProposalSchema,
  BotKnowledgeCleanupReceiptSchema,
  type BotKnowledgeSkill,
  type BotKnowledgePolicy,
} from "@getpaseo/protocol/bot-knowledge";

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
  lastCleanup: BotKnowledgeCleanupReceiptSchema.nullable().default(null),
  version: z.literal(1),
  bindings: z.array(BotKnowledgeBindingSchema).max(512),
  captures: z.array(BotResearchCaptureSchema).max(256),
  memories: z.array(BotSpecialistMemorySchema).max(128),
  proposals: z.array(BotLearningProposalSchema).max(128),
});
export type BotsKnowledgeState = z.infer<typeof BotsKnowledgeStateSchema>;
export interface BotsKnowledgePersistence {
  load(ownerId: string): Promise<unknown | null>;
  /** One service owns this atomic writer; malformed bytes must never be reset. */
  save(ownerId: string, state: BotsKnowledgeState): Promise<void>;
}
export interface BotsKnowledgeSkills {
  /** Implement through the existing skills catalog and its current project authorization. */
  list(access: BotsKnowledgeAccess, agentId: string): Promise<BotKnowledgeSkill[]>;
  read(
    access: BotsKnowledgeAccess,
    agentId: string,
    id: string,
    projectId?: string,
  ): Promise<(BotKnowledgeSkill & { content: string; editable: boolean }) | null>;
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
  ): Promise<{ dotId: string; spaceIds: string[]; policy: BotKnowledgePolicy } | null>;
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
  /** Which installed skills each Bot may use. Without it no skill can be granted or delivered. */
  skillGrants?: BotsSkillGrantsPersistence;
  /** Per-Bot playbook guides, loaded by trigger words on the first message. */
  playbooks?: BotsPlaybooksPersistence;
  /** Which memories are pinned or archived. Without it neither can be done. */
  memoryMarks?: BotsMemoryMarksPersistence;
  /** Owner-scoped history of memory changes, outside the Bot's reach, for one-click undo. */
  memoryHistory?: BotsMemoryHistoryPersistence;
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
  | "BOT_KNOWLEDGE_DENIED"
  | "BOT_KNOWLEDGE_INVALID"
  | "BOT_KNOWLEDGE_CONFLICT"
  | "BOT_KNOWLEDGE_NOT_FOUND"
  | "BOT_KNOWLEDGE_LIMIT"
  | "BOT_KNOWLEDGE_CANCELLED"
  | "BOT_KNOWLEDGE_UNAVAILABLE"
  | "BOT_KNOWLEDGE_REVIEW_CHANGED"
  | "BOT_KNOWLEDGE_NOT_ENROLLED"
  | "BOT_KNOWLEDGE_SKILLS_UNAVAILABLE"
  | "BOT_KNOWLEDGE_RETIRED"
  | "BOT_KNOWLEDGE_ENROLLMENT_UNAVAILABLE";
/**
 * Why a `BOT_KNOWLEDGE_LIMIT` refusal happened. The wire code stays `BOT_KNOWLEDGE_LIMIT` so earlier
 * clients still treat it as a known rejection; tools report the reason and a plain next step.
 */
export type BotsKnowledgeLimitReason = "pending_cap" | "run_cap";
export class BotsKnowledgeError extends Error {
  constructor(
    readonly code: BotsKnowledgeFailure,
    readonly reason?: BotsKnowledgeLimitReason,
  ) {
    super(code);
    this.name = "BotKnowledgeError";
  }
}
