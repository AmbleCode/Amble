import { z } from "zod";
import {
  SongLearningConfigurationSchema,
  SongPublishedSkillSchema,
  SongSkillDeliverySnapshotSchema,
  type SongLearningModel,
} from "@getpaseo/protocol/song-learning";
import type { BotsKnowledgeAccess, BotsKnowledgeToolPort } from "../knowledge/index.js";

export const BotsLearningStateSchema = z.strictObject({
  version: z.literal(1),
  configurations: z.array(SongLearningConfigurationSchema).max(512),
  skills: z.array(SongPublishedSkillSchema).max(512),
  // Published versions are immutable and retained after withdrawal; snapshots store references,
  // avoiding copying up to 1.5 MB of definitions on every admitted turn.
  snapshots: z
    .array(
      SongSkillDeliverySnapshotSchema.omit({ skills: true }).extend({
        skillIds: z.array(z.string().min(1).max(120)).max(64),
        /** Host-only canonical admission token. Never accepted from wire actions or included in delivery digests. */
        runToken: z.string().min(1).max(200).optional(),
      }),
    )
    .max(512),
});
export type BotsLearningState = z.infer<typeof BotsLearningStateSchema>;
export interface BotsLearningPersistence {
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, state: BotsLearningState): Promise<void>;
}
export interface BotsLearningPorts {
  knowledge: BotsKnowledgeToolPort;
  persistence: BotsLearningPersistence;
  /** Existing canonical agent/catalog owner: reject absent, archived, foreign or different-model agents. */
  validateLearningAgent?(
    access: BotsKnowledgeAccess,
    agentId: string,
    model: SongLearningModel,
  ): Promise<boolean>;
  /** Existing schedule owner: return only a schedule targeting this exact admitted learning agent. */
  readSchedule?(
    access: BotsKnowledgeAccess,
    scheduleId: string,
    learningAgentId: string,
  ): Promise<{
    id: string;
    enabled: boolean;
    nextRunAt: string | null;
  } | null>;
  /** Host-owned durable Song pause/authority check. No request can supply this callback. */
  assertRuntimeAllowed?(agentId: string, ownerId: string): Promise<void>;
  now?(): number;
  newId?(): string;
}
export type BotsLearningFailure =
  | "SONG_LEARNING_DENIED"
  | "SONG_LEARNING_INVALID"
  | "SONG_LEARNING_UNAVAILABLE"
  | "SONG_LEARNING_CONFLICT"
  | "SONG_LEARNING_REVIEW_CHANGED"
  | "SONG_LEARNING_NOT_FOUND"
  | "SONG_LEARNING_STALE_SNAPSHOT"
  | "SONG_LEARNING_LIMIT"
  | "SONG_LEARNING_CANCELLED";
export class BotsLearningError extends Error {
  constructor(readonly code: BotsLearningFailure) {
    super(code);
    this.name = "SongLearningError";
  }
}
