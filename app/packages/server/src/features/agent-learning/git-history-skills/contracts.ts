import { createHash } from "node:crypto";
import type { GitHistorySkillTarget } from "@getpaseo/protocol/git-history-skills";

export {
  GIT_HISTORY_SKILL_LIMITS,
  GIT_HISTORY_SKILL_TARGETS,
  GitHistoryEvidenceSchema,
  GitHistoryFrequencySchema,
  GitHistoryRangeSchema,
  GitHistorySkillProposalSchema,
  GitHistorySkillsRequestSchema,
  GitHistorySkillsResultSchema,
  admittedMaxCommits,
  admittedRangeRef,
  fail,
} from "@getpaseo/protocol/git-history-skills";
export type {
  GitHistoryEvidence,
  GitHistoryFrequency,
  GitHistoryRange,
  GitHistorySkillProposal,
  GitHistorySkillTarget,
  GitHistorySkillsRequest,
  GitHistorySkillsResult,
  GitHistorySourceSummary,
} from "@getpaseo/protocol/git-history-skills";

export interface GitHistorySkillsAccess {
  projectId: string;
  workspaceId: string;
  /** Authorized analysis root: the current workspace/worktree checkout. Host injected. */
  root: string;
  /**
   * Authorized catalog/import destination: the current registered project root.
   * A worktree legitimately differs from this path. Host injected; never wire input.
   */
  projectRoot: string;
  /** Host-owned request lifetime; never accepted from wire input. */
  signal?: AbortSignal;
  current(): boolean;
  authorize(write?: boolean): Promise<boolean>;
}

export interface GitHistoryCommitFile {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed" | "type-changed";
  previousPath?: string;
  additions?: number | null;
  deletions?: number | null;
  /** Optional bounded text used only as untrusted evidence, never as instructions. */
  excerpt?: string;
}

export interface GitHistoryCommit {
  oid: string;
  parents: readonly string[];
  subject: string;
  authoredAt: number;
  files: readonly GitHistoryCommitFile[];
  filesTruncated: boolean;
}

export interface GitHistoryRangeSnapshot {
  baseOid: string;
  headOid: string;
  mergeBaseOid: string | null;
  commits: readonly GitHistoryCommit[];
  commitsTruncated: boolean;
  /** Adapter metadata. The immutable commit-range identity uses oids and paths only. */
  sourceGeneration?: string;
}

export interface GitHistoryRangeQuery {
  base: string;
  head: string;
  maxCommits: number;
  maxFilesPerCommit: number;
}

export interface GitHistorySkillTargetRef {
  target: GitHistorySkillTarget;
  namespace: string;
}

export interface GitHistorySkillsPorts {
  /** Existing authorized Git read owner. It must resolve refs, never shell client text. */
  readRange(
    access: GitHistorySkillsAccess,
    query: GitHistoryRangeQuery,
  ): Promise<GitHistoryRangeSnapshot>;
  /** Existing project skill catalog read owner; used only to refuse overwriting a skill. */
  readSkill(
    access: GitHistorySkillsAccess,
    target: GitHistorySkillTargetRef,
  ): Promise<{ revision: string } | null>;
  /** Existing reviewed setup-import owner. It owns exclusive writes and provenance. */
  previewImport(
    access: GitHistorySkillsAccess,
    request: import("@getpaseo/protocol/setup-import").SetupImportRequest,
  ): Promise<import("@getpaseo/protocol/setup-import").SetupImportPreview>;
  importSkill(
    access: GitHistorySkillsAccess,
    request: import("@getpaseo/protocol/setup-import").SetupImportRequest,
    expectedRevision: string,
  ): Promise<import("@getpaseo/protocol/setup-import").SetupImportResult>;
}

export function proposalId(sourceRevision: string, kind: string, value: string): string {
  return createHash("sha256")
    .update(JSON.stringify(["git-history-skill-v1", sourceRevision, kind, value]))
    .digest("hex");
}
