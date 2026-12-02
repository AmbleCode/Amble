import { z } from "zod";

const id = z.string().trim().min(1).max(200);
export const ModelSchema = z.strictObject({
  agentId: id,
  provider: id,
  model: id,
  tokenBudget: z.number().int().min(1024).max(65536),
});
export type LearningModel = z.infer<typeof ModelSchema>;
export const SourceSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("directory"), relativePath: z.string().max(240) }),
  z.strictObject({ kind: z.literal("url"), url: z.string().url().max(2000) }),
  z.strictObject({ kind: z.literal("notes"), text: z.string().min(1).max(96000) }),
  z.strictObject({
    kind: z.literal("conversation"),
    conversationId: id,
    messageIds: z.array(id).min(1).max(24),
    finishedTurnId: id.optional(),
  }),
  z.strictObject({
    kind: z.literal("git-history"),
    base: id,
    head: id,
    maxCommits: z.number().int().min(1).max(200),
  }),
]);
export type LearningSource = z.infer<typeof SourceSchema>;
export const ReviewSchema = z.strictObject({
  source: SourceSchema,
  learner: ModelSchema,
  consentId: id,
  focus: z.string().max(500).default(""),
});
export type LearningReview = z.infer<typeof ReviewSchema>;
export const PolicySchema = z.strictObject({
  revision: z.number().int().nonnegative(),
  autoRefine: z.boolean(),
  curator: z
    .strictObject({ scheduleId: id, minimumIdleDays: z.number().int().min(1).max(3650) })
    .nullable(),
});
export type LearningPolicy = z.infer<typeof PolicySchema>;
export const EMPTY_POLICY: LearningPolicy = { revision: 0, autoRefine: false, curator: null };

export interface LearningAccess {
  ownerId: string;
  projectId: string;
  agentId: string;
  actor: "owner" | "agent";
  signal?: AbortSignal;
  current(): boolean;
  authorize(write?: boolean): Promise<boolean>;
}
export interface EvidenceRef {
  kind: string;
  ref: string;
}
export interface EvidenceDocument {
  ref: string;
  revision: string;
  text: string;
}
/** A source owner must bind the selected project, exact revisions and current source grants. */
export interface EvidenceSnapshot {
  documents: EvidenceDocument[];
  current(): Promise<boolean>;
}
export interface ScanFinding {
  kind:
    | "prompt-injection"
    | "invisible-unicode"
    | "bidi-control"
    | "exfiltration-pattern"
    | "secret-like";
  message: string;
  index: number;
  length: number;
}
export interface ContentScan {
  findings: ScanFinding[];
  severity: "none" | "review" | "block-recommended";
}
export interface SkillProposal {
  action: "create" | "patch" | "archive";
  skillName: string;
  scope: "project" | "user";
  baseRevision?: string;
  content?: string;
  patch?: string;
  references?: Array<{ path: string; content: string }>;
  rationale: string;
  evidence: EvidenceRef[];
  origin: "learn" | "refine" | "curator" | "agent";
  proposedBy: { agentId: string; projectId: string };
}
export interface MemoryProposal {
  op: "add" | "patch" | "remove";
  scope: "project" | "user";
  text: string;
  match?: string;
  rationale: string;
  evidence: EvidenceRef[];
}
export interface ProposalReceipt {
  proposalId: string;
  status: "pending";
}
export interface CanonicalSnapshot<T> {
  items: T[];
  current(): Promise<boolean>;
}
export interface JourneyRecord {
  id: string;
  title: string;
  createdAt: string;
  evidence: EvidenceRef[];
  status: "pending" | "approved" | "rejected" | "active" | "archived";
}
export interface LearnedSkill extends JourneyRecord {
  skillName: string;
  revision: string;
  scope: "project" | "user";
  origin: "agent" | "owner" | "imported";
  pinned: boolean;
  content: string;
}
export interface LearnedMemory extends JourneyRecord {
  scope: "project" | "user";
  text: string;
}
export interface JourneyEntry extends JourneyRecord {
  kind: "proposal" | "skill" | "memory";
}
export interface MaintenanceObservation {
  skillName: string;
  revision: string;
  freshness: "current" | "stale" | "unavailable";
  /** Coverage of ALL admitted skill-use evidence over this window, not token/cost reporting coverage. */
  coverage: "complete" | "partial" | "unavailable";
  observedUse: boolean | null;
  windowStart: string;
  windowEnd: string;
  evidence: EvidenceRef[];
}
export interface DisclosureAdmission {
  consentId: string;
  purpose: "learn" | "refine" | "curator";
  disclosure: "selected-source" | "transcript" | "skill-maintenance";
  learner: LearningModel;
  evidence: EvidenceRef[];
  /** Hash of the exact sanitized documents/focus sent to the learner. */
  digest: string;
}
export interface AgentLearningTask {
  purpose: "learn" | "refine" | "curator";
  learner: LearningModel;
  instructions: string;
  data: { untrusted: true; focus: string; documents: EvidenceDocument[] };
  signal?: AbortSignal;
}
export interface CanonicalSchedule {
  id: string;
  enabled: boolean;
  projectId: string;
  purpose: string;
}
export interface ScheduledRun {
  scheduleId: string;
  runId: string;
}
export interface LearningLoopPorts {
  readEvidence(access: LearningAccess, source: LearningSource): Promise<EvidenceSnapshot>;
  /** Compose BotsLearningService's configured canonical learner and actual provider/model catalog.
   * For refine, require the owner's explicitly chosen cheaper model. Never choose a fallback. */
  validateLearner(
    access: LearningAccess,
    learner: LearningModel,
    purpose: AgentLearningTask["purpose"],
  ): Promise<boolean>;
  /** Resolve owner consent over exact evidence/digest, provider/model and finite token budget.
   * Transcript disclosure requires separate explicit consent; agents cannot issue it. */
  assertDisclosureConsent(access: LearningAccess, admission: DisclosureAdmission): Promise<void>;
  /** Ordinary canonical agent execution, with native cancellation, token admission/limits and cleanup.
   * Return structured output as untrusted data; do not execute it or grant approval tools. */
  delegate(access: LearningAccess, task: AgentLearningTask): Promise<unknown>;
  scanContent(text: string, opts?: { source?: string }): ContentScan;
  submitSkillProposal(proposal: SkillProposal): Promise<ProposalReceipt>;
  submitMemoryProposal(proposal: MemoryProposal): Promise<ProposalReceipt>;
  readPolicy(access: LearningAccess): Promise<unknown | null>;
  savePolicy(
    access: LearningAccess,
    policy: LearningPolicy,
    expectedRevision: number,
  ): Promise<void>;
  readSchedule(access: LearningAccess, scheduleId: string): Promise<CanonicalSchedule | null>;
  assertScheduledRun(access: LearningAccess, run: ScheduledRun): Promise<void>;
  listProposals(access: LearningAccess): Promise<CanonicalSnapshot<JourneyRecord>>;
  listSkills(access: LearningAccess): Promise<CanonicalSnapshot<LearnedSkill>>;
  listMemories(access: LearningAccess): Promise<CanonicalSnapshot<LearnedMemory>>;
  readEffectiveness(access: LearningAccess): Promise<CanonicalSnapshot<MaintenanceObservation>>;
  now(): number;
}
export type LearningFailure =
  | "DENIED"
  | "INVALID"
  | "CANCELLED"
  | "STALE"
  | "LIMIT"
  | "UNSAFE_CONTENT"
  | "UNAVAILABLE"
  | "NOT_FOUND";
export class SkillLearningError extends Error {
  readonly code: string;
  constructor(reason: LearningFailure) {
    const code = `SKILL_LEARNING_${reason}`;
    super(code);
    this.name = "SkillLearningError";
    this.code = code;
  }
}
export function fail(reason: LearningFailure): never {
  throw new SkillLearningError(reason);
}
