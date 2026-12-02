import { createHash } from "node:crypto";

export const SKILL_AUTHORING_LIMITS = {
  content: 128 * 1024,
  reference: 64 * 1024,
  references: 8,
  rationale: 2000,
  evidence: 12,
  pendingPerAgent: 10,
  pendingPerProject: 50,
  retainedDecided: 200,
  patchEdits: 12,
} as const;

export type SkillScope = "project" | "user";
export type SkillProposalAction = "create" | "patch" | "archive";
export type SkillProposalOrigin = "learn" | "refine" | "curator" | "agent";
export type SkillProposalStatus = "pending" | "approved" | "rejected" | "stale";
export type ScanSeverity = "none" | "review" | "block-recommended";

export interface SkillPatchEdit {
  oldText: string;
  newText: string;
}
export interface SkillReference {
  path: string;
  content: string;
}
export interface SkillProposalInput {
  action: SkillProposalAction;
  skillName: string;
  scope: SkillScope;
  baseRevision?: string;
  /** Full new SKILL.md for `create`, or an alternative to `patch` for a whole-file replacement. */
  content?: string;
  /** Exact-once find/replace edits applied to the revision named by `baseRevision`. */
  patch?: readonly SkillPatchEdit[];
  /** Companion files, `create` only. */
  references?: readonly SkillReference[];
  rationale: string;
  evidence: readonly { kind: string; ref: string }[];
  origin: SkillProposalOrigin;
  proposedBy: { agentId: string; projectId: string };
  /** Optional idempotency key; a retry returns the original proposal. */
  requestId?: string;
}

export interface ScanFinding {
  kind: string;
  message: string;
  index: number;
  length: number;
  /** Which file in the package the finding came from. */
  path?: string;
}
export interface ScanReport {
  findings: ScanFinding[];
  severity: ScanSeverity;
}
/** Advisory scanner. Injected; `createSkillGuardScanner` is the shipped one. Absent means "unscanned". */
export type ContentScanner = (
  text: string,
  options?: Record<string, unknown>,
) => ScanReport | Promise<ScanReport>;
export interface ScanOutcome {
  /** "unscanned" means no scanner or a scanner failure. It is never treated as safe. */
  status: "scanned" | "unscanned";
  severity: ScanSeverity;
  findings: ScanFinding[];
}

export interface StoredSkillProposal {
  proposalId: string;
  requestId?: string;
  action: SkillProposalAction;
  skillName: string;
  scope: SkillScope;
  /** Project the skill belongs to; for user scope this is the proposer's project, kept as context. */
  projectId: string;
  baseRevision?: string;
  beforeContent: string | null;
  afterContent: string | null;
  references: SkillReference[];
  patch?: SkillPatchEdit[];
  rationale: string;
  evidence: { kind: string; ref: string }[];
  origin: SkillProposalOrigin;
  proposedBy: { agentId: string; projectId: string };
  createdAt: number;
  status: SkillProposalStatus;
  /** Binds the owner's review to the exact proposal content. */
  digest: string;
  scan: ScanOutcome;
  decidedAt?: number;
  decidedBy?: string;
  decisionNote?: string;
}

export interface TrustedDirectoryRecord {
  projectId: string;
  directory: string;
  trustedAt: number;
  trustedBy: string;
}
export interface SkillAuthoringState {
  version: 1;
  proposals: StoredSkillProposal[];
  /** `${projectId}\u0000${directory}` -> trust record. */
  trustedDirectories: Record<string, TrustedDirectoryRecord>;
  nudgesEnabled: boolean;
}
export const emptySkillAuthoringState = (): SkillAuthoringState => ({
  version: 1,
  proposals: [],
  trustedDirectories: {},
  nudgesEnabled: false,
});

export interface SkillAuthoringPersistence {
  load(): Promise<unknown | null>;
  save(state: SkillAuthoringState): Promise<void>;
}

export type SkillAuthoringFailure =
  | "SKILL_AUTHORING_DENIED"
  | "SKILL_AUTHORING_INVALID"
  | "SKILL_AUTHORING_NONCONFORMANT"
  | "SKILL_AUTHORING_NOT_FOUND"
  | "SKILL_AUTHORING_EXISTS"
  | "SKILL_AUTHORING_LIMIT"
  | "SKILL_AUTHORING_PATCH_NO_MATCH"
  | "SKILL_AUTHORING_PATCH_AMBIGUOUS"
  | "SKILL_AUTHORING_STALE"
  | "SKILL_AUTHORING_REVIEW_CHANGED"
  | "SKILL_AUTHORING_SCAN_ACK_REQUIRED"
  | "SKILL_AUTHORING_NOT_PENDING"
  | "SKILL_AUTHORING_UNAVAILABLE";
export class SkillAuthoringError extends Error {
  constructor(readonly code: SkillAuthoringFailure) {
    super(code);
    this.name = "SkillAuthoringError";
  }
}

/** The only principal that can decide a proposal. An agent identity can never be one. */
export interface SkillOwner {
  kind: "owner";
  ownerId: string;
  /** Re-checked at every decision against the host's live owner authority. */
  authorize(): Promise<boolean>;
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
