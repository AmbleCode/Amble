import { readSongAgentDescriptor } from "@getpaseo/protocol/song-creation";
import {
  createAgentEngineeringLearning,
  type LearningProjectAccess,
} from "../../../agent-learning/agent-engineering-learning/index.js";
import type { ChordsMemoryBotBinding, ChordsMemoryMountDeps } from "../memory-mount/index.js";
import type {
  MemoryAccess,
  MemoryScanner,
} from "../../../knowledge-and-memory/project-lessons/index.js";

/** Memory scope key of one bot workspace. Never a user project id, never bot-supplied. */
export const CHORDS_MEMORY_SCOPE_PREFIX = "chords-ws:";
export const chordsMemoryScopeKey = (workspaceId: string) =>
  `${CHORDS_MEMORY_SCOPE_PREFIX}${workspaceId}`;
const workspaceOf = (scopeKey: string) =>
  scopeKey.startsWith(CHORDS_MEMORY_SCOPE_PREFIX)
    ? scopeKey.slice(CHORDS_MEMORY_SCOPE_PREFIX.length)
    : null;

/** The host's record of an agent. The bot never supplies any of it. */
export interface ChordsBotRecord {
  id: string;
  labels: Record<string, string> | undefined;
  archived: boolean;
  internal: boolean;
  workspaceId: string | null;
  cwd: string;
}

export interface ChordsMemoryBindingDeps {
  readAgent(agentId: string): Promise<ChordsBotRecord | null>;
  /** Workspace registry placement proof. Absent on a legacy registry: nothing is bound. */
  capturePlacement?: (workspaceId: string) => Promise<{
    record: { cwd: string; archivedAt?: string | null };
    assertCurrent(): void;
  }>;
  /**
   * Current Chords authority for this bot (runtime not paused, live bot, owner-granted). Asked
   * again after every await and before every write by the Memory owner.
   */
  authorizeAgent(agentId: string): Promise<boolean>;
  /** Canonical provider session id of the live bot, or null. */
  sessionIdOf(agentId: string): string | null;
  /** Revision of one committed user/assistant message of a bot's own conversation, or null. */
  readMessageRevision(conversationId: string, messageId: string): Promise<string | null>;
  /** Daemon lifetime; aborting retires every access. */
  signal?: AbortSignal;
  ownerId?: string;
}

/**
 * Daemon-level binding of the existing project Memory owner (agent-engineering-learning over the
 * project filesystem gateway) to the workspace each Chords bot is registered in. It adds no store:
 * approved entries are the same `.lyre/project-brief.json` decisions the Memory panel edits, and
 * proposals use the existing `.lyre/project-lessons.json` sidecar. The memory scope is the bot's
 * own workspace; project access never reaches an owner's personal profile (user scope is not
 * mounted).
 *
 * Returns undefined when the host registry cannot prove placement, so the mount stays off.
 */
export function createChordsMemoryBinding(
  deps: ChordsMemoryBindingDeps,
):
  | (Pick<
      ChordsMemoryMountDeps,
      "resolveBot" | "authorizeBot" | "memoryEnabled" | "resolveSessionId" | "projectMemory"
    > & { resolveBot(agentId: string): Promise<ChordsMemoryBotBinding | null> })
  | undefined {
  if (!deps.capturePlacement) return undefined;
  const capture = deps.capturePlacement;
  const ownerId = deps.ownerId ?? "owner";
  const aborted = () => deps.signal?.aborted === true;

  async function resolveBot(agentId: string): Promise<ChordsMemoryBotBinding | null> {
    if (aborted()) return null;
    try {
      const agent = await deps.readAgent(agentId);
      if (
        !agent ||
        agent.id !== agentId ||
        agent.archived ||
        agent.internal ||
        !agent.workspaceId ||
        !readSongAgentDescriptor(agent.labels)
      )
        return null;
      const placement = await capture(agent.workspaceId);
      placement.assertCurrent();
      if (placement.record.archivedAt || placement.record.cwd !== agent.cwd) return null;
      return { projectId: chordsMemoryScopeKey(agent.workspaceId), ownerId };
    } catch {
      return null;
    }
  }

  async function resolveProject(scopeKey: string): Promise<LearningProjectAccess | null> {
    const workspaceId = workspaceOf(scopeKey);
    if (!workspaceId || aborted()) return null;
    try {
      const placement = await capture(workspaceId);
      placement.assertCurrent();
      if (placement.record.archivedAt) return null;
      const current = () => {
        try {
          placement.assertCurrent();
          return !aborted();
        } catch {
          return false;
        }
      };
      return {
        projectId: scopeKey,
        root: placement.record.cwd,
        ...(deps.signal ? { signal: deps.signal } : {}),
        current,
        // Owner authority for a write is added per apply by the Memory owner adapter.
        authorize: async () => current(),
      };
    } catch {
      return null;
    }
  }

  async function validateMessage(
    access: MemoryAccess,
    evidence: { conversationId: string; messageId: string; revision: string },
  ): Promise<boolean> {
    if (access.scope.kind !== "project") return false;
    // A bot may cite only its own conversation; the owner may review any bot of the same scope.
    if (access.actor === "agent" && evidence.conversationId !== access.agentId) return false;
    const source = await resolveBot(evidence.conversationId);
    if (!source || source.projectId !== access.scope.projectId) return false;
    return (
      (await deps.readMessageRevision(evidence.conversationId, evidence.messageId)) ===
      evidence.revision
    );
  }

  let consentOf: ((projectId: string) => Promise<boolean>) | undefined;

  return {
    resolveBot,
    async authorizeBot(agentId, projectId) {
      const bound = await resolveBot(agentId);
      if (!bound || bound.projectId !== projectId) return false;
      return (
        (await deps.authorizeAgent(agentId)) && (await resolveBot(agentId))?.projectId === projectId
      );
    },
    async memoryEnabled(projectId) {
      // Fails closed until the Memory owner is bound and on any read failure.
      try {
        return (await consentOf?.(projectId)) === true;
      } catch {
        return false;
      }
    },
    async resolveSessionId(agentId) {
      return (await resolveBot(agentId)) ? deps.sessionIdOf(agentId) : null;
    },
    projectMemory: {
      bind(scanContent: MemoryScanner) {
        const learning = createAgentEngineeringLearning({
          resolveProject: async (projectId) => {
            const access = await resolveProject(projectId);
            if (!access) throw new Error("AGENT_ENGINEERING_DENIED");
            return access;
          },
          // Lesson evidence flows are the interactive session's; none is reachable from here.
          readSelectedMessage: async () => null,
          readSelectedCheck: async () => null,
          readPublication: async () => null,
          readRun: async () => null,
          botMemory: { validateMessage, scanContent },
        });
        const changes = learning.memoryChanges!;
        consentOf = async (projectId) => {
          const access = await resolveProject(projectId);
          if (!access) return false;
          const view: MemoryAccess = {
            scope: { kind: "project", projectId },
            ownerId,
            actor: "owner",
            agentId: ownerId,
            authorize: async () => access.current(),
            memoryEnabled: async () => true,
          };
          return (await changes.readConsent(view)).enabled;
        };
        return { proposals: learning.lessons, changes };
      },
    },
  };
}
