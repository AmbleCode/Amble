import type { Decision, ProjectBrief } from "@getpaseo/protocol/project-memory";
import {
  AgentMemoryError,
  type MemoryAccess,
  type MemoryChange,
  type MemoryChangePorts,
  type MemoryEntry,
  type MemoryProposal,
  type MemoryScanner,
} from "../../knowledge-and-memory/project-lessons/index.js";
import type { LearningProjectAccess } from "./contracts.js";

/**
 * Bot-side inputs the Memory owner cannot know. The host binding decides whether a conversation
 * belongs to the bound project and whether a message revision is still current; the Memory owner
 * only asks.
 */
export interface BotMemoryPorts {
  validateMessage(
    access: MemoryAccess,
    evidence: { conversationId: string; messageId: string; revision: string },
  ): Promise<boolean>;
  /** The mount's single advisory scanner. */
  scanContent: MemoryScanner;
}

/** The slice of the existing Memory loader this adapter needs. */
export interface LoadedProjectMemory {
  revision: string;
  enabled: boolean;
  decisions: Decision[];
  local: { data: Pick<ProjectBrief, "recall" | "blockedConversations"> };
  preference: { data: { scope: string } };
}
export interface MemoryMutationInput {
  id?: string;
  title?: string;
  text?: string;
  evidence?: never[];
  /** Conversation that the owner-approved decision cites as its origin. Provenance only. */
  originConversationId?: string | null;
  disableDecisionIds: string[];
  replaceDecisionId?: string;
  /** Called immediately before the gateway write; throws to abort. */
  authorizeWrite?: () => Promise<void>;
}

const DEFINITIVE: Record<string, ConstructorParameters<typeof AgentMemoryError>[0]> = {
  PROJECT_LESSONS_DECISION_CHANGED: "CONFLICT",
  PROJECT_LESSONS_CONFLICT_REVIEW_REQUIRED: "CONFLICT",
  PROJECT_LESSONS_MEMORY_OFF: "MEMORY_OFF",
  PROJECT_LESSONS_EVIDENCE_CHANGED: "EVIDENCE_CHANGED",
  PROJECT_LESSONS_MEMORY_UNAVAILABLE: "UNAVAILABLE",
  AGENT_ENGINEERING_DENIED: "DENIED",
  AGENT_ENGINEERING_STORAGE_CONFLICT: "CONFLICT",
};

/** Maps owner/storage failures to the closed Memory failure vocabulary; never leaks raw messages. */
export function toMemoryFailure(error: unknown): AgentMemoryError {
  if (error instanceof AgentMemoryError) return error;
  const code = error instanceof Error ? DEFINITIVE[error.message] : undefined;
  return new AgentMemoryError(code ?? "UNAVAILABLE");
}

/**
 * Whether the stored decision already equals the outcome the owner approved. Used to recognize a
 * write that landed, so an uncertain apply is recovered, never replayed. `remove` is a recall
 * disable: the entry and its provenance stay for the owner's own delete control.
 */
function matchesApproved(change: MemoryChange, current: Decision | undefined): boolean {
  if (change.action === "remove") return !current || !current.recall;
  return (
    !!current &&
    current.recall &&
    current.title === change.entry.title &&
    current.text === change.entry.text
  );
}

type ReadBack = "landed" | "unchanged" | "moved" | "unreadable";
async function readBack(
  load: (access: LearningProjectAccess) => Promise<LoadedProjectMemory>,
  bound: LearningProjectAccess,
  change: MemoryChange,
  revisionBefore: string,
): Promise<ReadBack> {
  let after: LoadedProjectMemory;
  try {
    after = await load(bound);
  } catch {
    return "unreadable";
  }
  if (
    matchesApproved(
      change,
      after.decisions.find((row) => row.id === change.entry.id),
    )
  )
    return "landed";
  return after.revision === revisionBefore ? "unchanged" : "moved";
}

function mutationInput(
  proposal: MemoryProposal,
  authorizeWrite: () => Promise<void>,
): MemoryMutationInput {
  const { change } = proposal;
  if (change.action === "remove") return { disableDecisionIds: [change.entry.id], authorizeWrite };
  const origin = proposal.evidence.find((row) => "conversationId" in row);
  return {
    id: change.entry.id,
    title: change.entry.title,
    text: change.entry.text,
    originConversationId: origin && "conversationId" in origin ? origin.conversationId : null,
    disableDecisionIds: [],
    ...(change.action === "patch" ? { replaceDecisionId: change.entry.id } : {}),
    authorizeWrite,
  };
}

/**
 * Project-scope `MemoryChangePorts` over the existing Memory owner (`.lyre/project-brief.json`
 * through the project filesystem gateway). It adds no store: approved changes land in the same
 * decisions the Memory panel edits, with the same revision CAS, recall/contribution Off and
 * blocked-conversation rules. User scope is not supported here.
 */
export function createProjectMemoryChanges(deps: {
  ports: BotMemoryPorts;
  project(projectId: string): Promise<LearningProjectAccess>;
  loadMemory(access: LearningProjectAccess): Promise<LoadedProjectMemory>;
  mutateMemory(
    access: LearningProjectAccess,
    expectedRevision: string,
    input: MemoryMutationInput,
  ): Promise<Decision | undefined>;
  fingerprint(value: unknown): string;
}): MemoryChangePorts {
  const { fingerprint } = deps;
  const projectId = (access: MemoryAccess) => {
    if (access.scope.kind !== "project") throw new AgentMemoryError("DENIED");
    return access.scope.projectId;
  };
  const load = async (access: MemoryAccess) => {
    try {
      const bound = await deps.project(projectId(access));
      return { bound, memory: await deps.loadMemory(bound) };
    } catch (error) {
      throw toMemoryFailure(error);
    }
  };
  const entryRevision = (row: Decision) => fingerprint(row);
  // Provenance identity of a saved decision: stable across edits, so approving a change to an
  // entry does not invalidate that entry's own citation. Edits are guarded by `entryRevision` CAS.
  const sourceRevision = (row: Decision) =>
    fingerprint({ id: row.id, createdAt: row.createdAt, origin: row.origin });
  const entryOf = (id: string, row: Decision): MemoryEntry => ({
    id: row.id,
    title: row.title,
    text: row.text,
    revision: entryRevision(row),
    enabled: row.recall,
    evidence: [
      { kind: "manual-decision", projectId: id, decisionId: row.id, revision: sourceRevision(row) },
    ],
  });
  return {
    scanContent: deps.ports.scanContent,
    async readConsent(access) {
      const { memory } = await load(access);
      return {
        enabled: memory.enabled,
        // Only the contribution settings: approving one proposal must not stale the others' consent.
        revision: fingerprint({
          recall: memory.local.data.recall,
          scope: memory.preference.data.scope,
          blocked: memory.local.data.blockedConversations,
        }),
        sessionSnapshot: memory.enabled,
      };
    },
    async readMemory(access) {
      const { memory } = await load(access);
      return {
        revision: memory.revision,
        enabled: memory.enabled,
        entries: memory.decisions
          .filter((row) => row.kind !== "question")
          .map((row) => entryOf(projectId(access), row)),
      };
    },
    async validateEvidence(access, evidence) {
      const id = projectId(access);
      if (evidence.projectId !== id) return false;
      const { memory } = await load(access);
      if (!memory.enabled) return false;
      if ("decisionId" in evidence) {
        const row = memory.decisions.find((item) => item.id === evidence.decisionId);
        return !!row && sourceRevision(row) === evidence.revision;
      }
      if (memory.local.data.blockedConversations.includes(evidence.conversationId)) return false;
      try {
        return await deps.ports.validateMessage(access, {
          conversationId: evidence.conversationId,
          messageId: evidence.messageId,
          revision: evidence.revision,
        });
      } catch (error) {
        throw toMemoryFailure(error);
      }
    },
    async apply(access, proposal, authorizeWrite) {
      const id = projectId(access);
      if (
        access.actor !== "owner" ||
        proposal.scope.kind !== "project" ||
        proposal.scope.projectId !== id
      )
        throw new AgentMemoryError("DENIED");
      const { bound: base, memory: before } = await load(access);
      // Filesystem-gateway writes also need the owner's live authority, not just project access.
      const bound: LearningProjectAccess = {
        ...base,
        authorize: async (write) =>
          (await base.authorize(write)) && (!write || (await access.authorize())),
      };
      const { change } = proposal;
      const target = before.decisions.find((row) => row.id === change.entry.id);
      if (!before.enabled) throw new AgentMemoryError("MEMORY_OFF");
      if (matchesApproved(change, target)) {
        // Already landed (for example the proposal sidecar write failed afterwards): no second write.
        await authorizeWrite();
        return;
      }
      // Both the snapshot and the target entry must be what the bot saw; never overwrite a newer edit.
      if (before.revision !== proposal.memoryRevision) throw new AgentMemoryError("CONFLICT");
      if (change.action === "add") {
        if (target) throw new AgentMemoryError("CONFLICT");
      } else if (!target || entryRevision(target) !== change.expectedEntryRevision) {
        throw new AgentMemoryError("CONFLICT");
      }
      const input = mutationInput(proposal, authorizeWrite);
      await authorizeWrite();
      let failure: unknown;
      try {
        await deps.mutateMemory(bound, before.revision, input);
      } catch (error) {
        failure = error ?? new Error("unknown");
      }
      // Success is confirmed, and a failure explained, only by reading Memory back.
      const seen = await readBack(deps.loadMemory, bound, change, before.revision);
      if (seen === "landed") return;
      if (failure === undefined || seen === "unreadable")
        throw new AgentMemoryError("APPLY_UNKNOWN");
      const known = failure instanceof Error ? DEFINITIVE[failure.message] : undefined;
      if (seen === "unchanged" || failure instanceof AgentMemoryError || known)
        throw toMemoryFailure(failure);
      throw new AgentMemoryError("APPLY_UNKNOWN");
    },
  };
}
