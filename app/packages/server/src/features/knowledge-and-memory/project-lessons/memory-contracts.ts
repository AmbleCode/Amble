import { createHash } from "node:crypto";
import { z } from "zod";

const id = z.string().min(1).max(120);
export const MemoryScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("project"), projectId: id }),
  z.strictObject({ kind: z.literal("user"), ownerId: id }),
]);
export type MemoryScope = z.infer<typeof MemoryScopeSchema>;
export const MemoryEvidenceSchema = z.union([
  z.strictObject({
    projectId: id,
    conversationId: id,
    messageId: id,
    revision: z.string().min(1).max(200),
  }),
  // Existing explicit manual Memory has no conversation/provider identity.
  // Cite that actual decision revision instead of fabricating a message.
  z.strictObject({
    kind: z.literal("manual-decision"),
    projectId: id,
    decisionId: id,
    revision: z.string().min(1).max(200),
  }),
]);
export type MemoryEvidence = z.infer<typeof MemoryEvidenceSchema>;
export const MemoryEntrySchema = z.strictObject({
  id,
  title: z.string().trim().min(1).max(120),
  text: z.string().trim().min(1).max(4000),
  revision: z.string().min(1).max(200),
  enabled: z.boolean(),
  evidence: z.array(MemoryEvidenceSchema).min(1).max(8),
});
export type MemoryEntry = z.infer<typeof MemoryEntrySchema>;
export const MemorySnapshotSchema = z.strictObject({
  revision: z.string().min(1).max(200),
  enabled: z.boolean(),
  entries: z.array(MemoryEntrySchema).max(40),
});
export type MemorySnapshot = z.infer<typeof MemorySnapshotSchema>;
export const MemoryScanSchema = z.strictObject({
  findings: z
    .array(
      z.strictObject({
        kind: z.string().min(1).max(100),
        message: z.string().max(1000),
        index: z.number().int().nonnegative(),
        length: z.number().int().nonnegative(),
      }),
    )
    .max(256),
  severity: z.enum(["none", "review", "block-recommended"]),
});
export type MemoryScan = z.infer<typeof MemoryScanSchema>;
export type MemoryScanner = (
  text: string,
  opts?: { source?: string },
) => MemoryScan | Promise<MemoryScan>;
const add = z.strictObject({
  action: z.literal("add"),
  title: MemoryEntrySchema.shape.title,
  text: MemoryEntrySchema.shape.text,
});
const patch = z.strictObject({
  action: z.literal("patch"),
  match: z.string().min(1).max(4000),
  replacement: z.string().max(4000),
});
const remove = z.strictObject({ action: z.literal("remove"), match: z.string().min(1).max(4000) });
export const MemoryWriteSchema = z.strictObject({
  requestId: id,
  change: z.discriminatedUnion("action", [add, patch, remove]),
  evidence: z.array(MemoryEvidenceSchema).min(1).max(8),
});
export type MemoryWrite = z.infer<typeof MemoryWriteSchema>;
export const MemoryChangeSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), entry: MemoryEntrySchema }),
  z.strictObject({
    action: z.literal("patch"),
    entry: MemoryEntrySchema,
    expectedEntryRevision: z.string().min(1).max(200),
  }),
  z.strictObject({
    action: z.literal("remove"),
    entry: MemoryEntrySchema,
    expectedEntryRevision: z.string().min(1).max(200),
  }),
]);
export type MemoryChange = z.infer<typeof MemoryChangeSchema>;
export const MemoryProposalSchema = z.strictObject({
  id,
  requestId: id,
  requestDigest: z.string().regex(/^[a-f0-9]{64}$/),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  scope: MemoryScopeSchema,
  agentId: id,
  consentRevision: z.string().min(1).max(200),
  memoryRevision: z.string().min(1).max(200),
  change: MemoryChangeSchema,
  evidence: z.array(MemoryEvidenceSchema).min(1).max(8),
  scan: MemoryScanSchema,
  createdAt: z.number().int().safe().nonnegative(),
  decision: z.enum(["pending", "approved", "declined"]),
});
export type MemoryProposal = z.infer<typeof MemoryProposalSchema>;
/** Host-created authority only. Never deserialize these callbacks from tool input. */
export interface MemoryAccess {
  scope: MemoryScope;
  ownerId: string;
  actor: "owner" | "agent";
  agentId: string;
  authorize(): Promise<boolean>;
  /** Global/conversation Memory Off; independent of user-profile consent. */
  memoryEnabled(): Promise<boolean>;
}
export interface MemoryConsent {
  enabled: boolean;
  revision: string;
  sessionSnapshot: boolean;
}
export interface MemoryChangePorts {
  readConsent(access: MemoryAccess): Promise<MemoryConsent>;
  readMemory(access: MemoryAccess): Promise<MemorySnapshot>;
  validateEvidence(access: MemoryAccess, evidence: MemoryEvidence): Promise<boolean>;
  scanContent: MemoryScanner;
  /** Existing Memory owner must CAS both snapshot and target revisions, recheck
   * authorizeWrite immediately at mutation, preserve provenance and durably dedupe
   * by proposal.id. An uncertain write is recovered with the same proposal only. */
  apply(
    access: MemoryAccess,
    proposal: MemoryProposal,
    authorizeWrite: () => Promise<void>,
  ): Promise<void>;
  /** Separate owner-keyed storage; never represent user scope as a fabricated project. */
  userProposals?: {
    load(ownerId: string): Promise<unknown | null>;
    save(
      ownerId: string,
      state: MemoryProposalState,
      expectedRevision: number,
      authorizeWrite: () => Promise<void>,
    ): Promise<void>;
  };
}
export const MemoryProposalStateSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().safe().nonnegative(),
  memoryProposals: z.array(MemoryProposalSchema).max(128),
});
export type MemoryProposalState = z.infer<typeof MemoryProposalStateSchema>;
export type MemoryProposalRequest =
  | { action: "propose"; write: MemoryWrite }
  | { action: "list" }
  | { action: "decide"; id: string; expectedDigest: string; decision: "approve" | "decline" };

export function memoryDigest(value: unknown): string {
  const canonical = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(canonical);
    if (input && typeof input === "object")
      return Object.fromEntries(
        Object.entries(input)
          .filter(([, item]) => item !== undefined)
          .sort(([a], [b]) => a.localeCompare(b, "en"))
          .map(([key, item]) => [key, canonical(item)]),
      );
    return input;
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)))
    .digest("hex");
}
export function proposalDigest(proposal: Omit<MemoryProposal, "digest" | "decision">): string {
  return memoryDigest(proposal);
}
export type MemoryFailure =
  | "DENIED"
  | "MEMORY_OFF"
  | "INVALID"
  | "UNAVAILABLE"
  | "CONSENT_REQUIRED"
  | "EVIDENCE_CHANGED"
  | "MATCH_NOT_UNIQUE"
  | "LIMIT"
  | "CONFLICT"
  | "REVIEW_CHANGED"
  | "CANCELLED"
  /** The Memory write may or may not have landed; re-read before any further decision. */
  | "APPLY_UNKNOWN";
export class AgentMemoryError extends Error {
  constructor(readonly code: MemoryFailure) {
    super(
      code === "LIMIT"
        ? "AGENT_MEMORY_LIMIT: Consolidate existing memory before proposing more."
        : `AGENT_MEMORY_${code}`,
    );
    this.name = "AgentMemoryError";
  }
}
export async function assertMemoryAccess(access: MemoryAccess): Promise<void> {
  if (
    !access ||
    !MemoryScopeSchema.safeParse(access.scope).success ||
    !access.ownerId ||
    !access.agentId ||
    !["owner", "agent"].includes(access.actor) ||
    (access.scope.kind === "user" && access.scope.ownerId !== access.ownerId) ||
    !(await access.authorize())
  )
    throw new AgentMemoryError("DENIED");
  if (!(await access.memoryEnabled())) throw new AgentMemoryError("MEMORY_OFF");
  if (!(await access.authorize())) throw new AgentMemoryError("DENIED");
}
