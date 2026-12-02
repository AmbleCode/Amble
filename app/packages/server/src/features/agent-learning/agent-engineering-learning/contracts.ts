import type { LessonEvidence } from "../../knowledge-and-memory/project-lessons/index.js";
import type {
  SkillVersion,
  SkillEvaluationAdmission,
  SkillComparisonSelection,
  SkillComparisonPreview,
} from "../skill-effectiveness/index.js";
import type { RunEvidenceRecord } from "../../verification/run-evidence/index.js";
import type { BotMemoryPorts } from "./memory-changes.js";

export interface LearningProjectAccess {
  projectId: string;
  root: string;
  signal?: AbortSignal;
  current(): boolean;
  authorize(write?: boolean): Promise<boolean>;
}
export interface LearningMessageSource {
  id: string;
  conversationId: string;
  provider: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  revision: string;
  sourceRevision: string | null;
}
export interface LearningRunSource {
  record: RunEvidenceRecord;
  /** Canonical delivery/tool owners, not a model's self-report. */
  skills: { skill: SkillVersion; selected: boolean; loaded: boolean; observedUse: boolean }[];
  taskCategory: string;
  corrections: number | null;
  elapsedMs: number | null;
}
export interface AgentEngineeringLearningPorts {
  /** Existing registered project/grant owner; every project/root is resolved anew. */
  resolveProject(projectId: string): Promise<LearningProjectAccess | null>;
  /** Existing checkout owner; authorize the returned repository checkout separately. */
  resolveRepository?(
    access: LearningProjectAccess,
  ): Promise<{ access: LearningProjectAccess; worktreeLabel: string }>;
  /** Exact explicitly selected message only. No automatic transcript observation. */
  readSelectedMessage(
    access: LearningProjectAccess,
    conversationId: string,
    messageId: string,
  ): Promise<LearningMessageSource | null>;
  readSelectedCheck(
    access: LearningProjectAccess,
    receiptId: string,
  ): Promise<{
    id: string;
    revision: string;
    sourceRevision: string;
    resultRevision: string;
  } | null>;
  /** Immutable Song publication or an actually retained catalog revision; no invented history. */
  readPublication(
    access: LearningProjectAccess,
    skill: SkillVersion,
  ): Promise<(SkillVersion & { withdrawn: boolean }) | null>;
  capturePublicationCurrent?(
    access: LearningProjectAccess,
    skill: SkillVersion,
    withdrawn: boolean,
  ): Promise<(() => boolean) | null>;
  readRun(access: LearningProjectAccess, runId: string): Promise<LearningRunSource | null>;
  evaluation?: {
    preview(
      access: LearningProjectAccess,
      baseline: SkillVersion,
      candidate: SkillVersion,
      evaluationAgentId: string,
    ): Promise<SkillComparisonPreview>;
    assertPreviewCurrent(
      access: LearningProjectAccess,
      preview: SkillComparisonPreview,
    ): Promise<void>;
    admit(
      access: LearningProjectAccess,
      baseline: SkillVersion,
      candidate: SkillVersion,
      selection?: SkillComparisonSelection,
    ): Promise<SkillEvaluationAdmission>;
    assertCurrent(
      access: LearningProjectAccess,
      admission: SkillEvaluationAdmission,
    ): Promise<void>;
  };
  /**
   * COMPAT(songChordsMemory): optional. When present, the proposal owner also gets project-scope
   * `memoryChanges` ports (bot Memory proposals applied by an owner decision). Absent: unchanged.
   */
  botMemory?: BotMemoryPorts;
  now?(): number;
}
export function selectedMessageEvidence(
  projectId: string,
  source: LearningMessageSource,
): LessonEvidence {
  return {
    id: source.id,
    projectId,
    conversationId: source.conversationId,
    provider: source.provider,
    messageId: source.id,
    revision: source.revision,
    sourceRevision: source.sourceRevision,
    resultRevision: null,
    kind: source.role === "user" ? "user-correction" : "assistant-message",
  };
}
