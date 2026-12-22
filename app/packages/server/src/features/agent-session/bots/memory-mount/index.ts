import { randomUUID } from "node:crypto";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import {
  AgentMemorySessions,
  fenceMemoryContext,
  registerAgentMemoryToolsInScope,
  type AgentMemoryToolPort,
} from "../../../agent-tools/agent-memory/index.js";
import {
  AgentMemoryError,
  assertMemoryAccess,
  MemoryScanSchema,
  type MemoryAccess,
  type MemoryChangePorts,
  type MemoryScan,
  type MemoryScanner,
  type ProjectLessonsService,
} from "../../../knowledge-and-memory/project-lessons/index.js";
import { renderSnapshotText, summarizeScans, type SnapshotScanSummary } from "./snapshot.js";

export { createChordsMemoryReviewRpc } from "./review.js";
export type { ChordsMemoryReviewRequest, ChordsMemoryReviewRow } from "./review.js";
export { renderSnapshotText } from "./snapshot.js";

type Register = (
  name: string,
  config: Omit<PaseoToolDefinition, "name" | "handler" | "group" | "scope" | "permission">,
  handler: PaseoToolDefinition["handler"],
) => void;

/** What the host knows about a live Chords bot. The bot never supplies any of it. */
export interface ChordsMemoryBotBinding {
  /** Project (or bot workspace) whose Memory the host binds this bot to. */
  projectId: string;
  ownerId: string;
}

export interface ChordsMemoryMountDeps {
  /** Null for anything that is not a live, unarchived Chords bot bound to a project. */
  resolveBot(agentId: string): Promise<ChordsMemoryBotBinding | null>;
  /** Current bot/runtime/project grant. Re-asked after every await and before every write. */
  authorizeBot(agentId: string, projectId: string): Promise<boolean>;
  /** Global/conversation Memory Off for the bound project. */
  memoryEnabled(projectId: string): Promise<boolean>;
  resolveSessionId(agentId: string): Promise<string | null>;
  /**
   * The existing project Memory owner. The mount hands it the one advisory scanner so admission,
   * recall and snapshot scans share it; the owner builds its proposal queue
   * (ProjectLessonsService) and read ports around that scanner. Absent means the Memory owner is
   * not bound on this host and the mount stays off.
   */
  projectMemory?: {
    bind(scanContent: MemoryScanner): {
      proposals: Pick<ProjectLessonsService, "executeMemoryChange">;
      changes: Pick<MemoryChangePorts, "readConsent" | "readMemory" | "validateEvidence">;
    };
  };
  /** Advisory scanner. None is currently provided, so scans report as unavailable. */
  scanner?: MemoryScanner;
  /**
   * Reference text of the owner's shared person-level facts (the person-memory store). Only the
   * host-side start-of-conversation path reads it: no agent tool and no agent access reaches the
   * user scope. Empty when there is nothing to share, and on any refusal.
   */
  personFactsText?(authorize: () => Promise<boolean>): Promise<string>;
  everyBotInstructionsText?(authorize: () => Promise<boolean>): Promise<string>;
  /**
   * Provider delivery of the prepared snapshot. Absent or `unsupported` is reported as such; it is
   * never reported as delivered. The text is reference data, never an instruction.
   */
  deliverSnapshot?(input: {
    agentId: string;
    sessionId: string;
    text: string;
    signal?: AbortSignal;
  }): Promise<"delivered" | "unsupported">;
}

export interface ChordsMemorySnapshotReport {
  /** Whether Amble prepared a bounded snapshot. Independent of provider delivery. */
  preparation: {
    status: "ready" | "empty" | "unavailable" | "denied";
    /** Memory failure code when not ready. */
    code?: string;
    entryCount: number;
    truncated: boolean;
    bytes: number;
    digest?: string;
    scan: SnapshotScanSummary;
  };
  delivery: {
    status: "delivered" | "unsupported" | "failed" | "withheld" | "not_attempted";
  };
}

const UNAVAILABLE_SCAN: MemoryScan = {
  findings: [
    {
      kind: "scan-unavailable",
      message: "The content scan did not run. This is not evidence that the text is safe.",
      index: 0,
      length: 0,
    },
  ],
  severity: "review",
};

/** Names this slice does not mount (no conversation index or history source is bound yet). */
const UNMOUNTED_TOOLS = new Set(["search_past_conversations"]);

/**
 * Chords bot Memory: proposals, a bounded session-start snapshot and an advisory scan, composed
 * from the existing agent-memory and project-lessons owners. Nothing starts at
 * construction. `dispose()` retires every snapshot; the host calls it at teardown.
 * User-profile memory is never reachable by an agent: project access does not grant an owner's
 * personal profile and the agent tools resolve the project scope only. The owner's shared
 * person-level facts reach a Bot only as host-delivered text in `prepareScopeSnapshotText`.
 */
export function createChordsMemoryMount(deps: ChordsMemoryMountDeps) {
  if (!deps.projectMemory) return undefined;
  let disposed = false;
  const agentEpoch = new Map<string, number>();
  const projectEpoch = new Map<string, number>();
  const epochOf = (agentId: string, projectId: string) =>
    `${agentEpoch.get(agentId) ?? 0}:${projectEpoch.get(projectId) ?? 0}`;

  const scanContent: MemoryScanner = async (text, opts) => {
    if (!deps.scanner) return UNAVAILABLE_SCAN;
    try {
      return MemoryScanSchema.parse(await deps.scanner(text, opts));
    } catch {
      return UNAVAILABLE_SCAN;
    }
  };
  const memory = deps.projectMemory.bind(scanContent);
  const sessions = new AgentMemorySessions({ ...memory.changes, scanContent });

  async function agentAccess(
    agentId: string,
    scope: "project" | "user",
  ): Promise<MemoryAccess | null> {
    if (disposed || scope !== "project") return null;
    const bound = await deps.resolveBot(agentId);
    if (!bound) return null;
    const captured = epochOf(agentId, bound.projectId);
    return {
      scope: { kind: "project", projectId: bound.projectId },
      ownerId: bound.ownerId,
      actor: "agent",
      agentId,
      authorize: async () =>
        !disposed &&
        epochOf(agentId, bound.projectId) === captured &&
        (await deps.authorizeBot(agentId, bound.projectId)) &&
        !disposed &&
        epochOf(agentId, bound.projectId) === captured,
      memoryEnabled: () => deps.memoryEnabled(bound.projectId),
    };
  }

  const port: AgentMemoryToolPort = {
    proposals: memory.proposals,
    sessions,
    resolveAccess: agentAccess,
    resolveSessionId: (agentId) => deps.resolveSessionId(agentId),
    captureOutputGuard: (access) => {
      const projectId = access.scope.kind === "project" ? access.scope.projectId : "";
      const captured = epochOf(access.agentId, projectId);
      return () => {
        if (disposed || epochOf(access.agentId, projectId) !== captured)
          throw new AgentMemoryError("DENIED");
      };
    },
    search: async () => {
      throw new AgentMemoryError("UNAVAILABLE");
    },
  };

  async function botOwnText(
    binding: ChordsMemoryBotBinding,
    authorize: () => Promise<boolean>,
  ): Promise<string> {
    const sessionId = `startup-${randomUUID()}`;
    const access: MemoryAccess = {
      scope: { kind: "project", projectId: binding.projectId },
      ownerId: binding.ownerId,
      actor: "owner",
      agentId: "owner",
      authorize: async () => !disposed && (await authorize()),
      memoryEnabled: () => deps.memoryEnabled(binding.projectId),
    };
    try {
      const snapshot = await sessions.startSession(access, sessionId);
      return renderSnapshotText(snapshot).text;
    } catch {
      return "";
    } finally {
      try {
        sessions.closeSession(access, sessionId);
      } catch {
        // The snapshot text was already copied out.
      }
    }
  }

  return {
    /** Registers Memory proposal and recall tools. There is no approval tool by construction. */
    registerTools(
      scope: { callerAgentId?: string; agentSchemas?: boolean; voiceOnly?: boolean },
      register: Register,
    ) {
      registerAgentMemoryToolsInScope(scope, port, (name, config, handler) => {
        if (!UNMOUNTED_TOOLS.has(name)) register(name, config, handler);
      });
    },
    /**
     * Once per bot session. Reports preparation and provider delivery separately; either can fail
     * without the other. A scan result is advisory and never proof of safety.
     */
    async prepareSessionSnapshot(
      agentId: string,
      sessionId: string,
      signal?: AbortSignal,
    ): Promise<ChordsMemorySnapshotReport> {
      const none: SnapshotScanSummary = { state: "complete", worst: "none", flagged: 0 };
      const failed = (
        status: "unavailable" | "denied",
        code: string,
      ): ChordsMemorySnapshotReport => ({
        preparation: { status, code, entryCount: 0, truncated: false, bytes: 0, scan: none },
        delivery: { status: "not_attempted" },
      });
      const access = await agentAccess(agentId, "project");
      if (!access) return failed("denied", "AGENT_MEMORY_DENIED");
      let snapshot;
      try {
        snapshot = await sessions.startSession(access, sessionId);
      } catch (error) {
        const code = error instanceof AgentMemoryError ? error.message : "AGENT_MEMORY_UNAVAILABLE";
        return failed(code === "AGENT_MEMORY_DENIED" ? "denied" : "unavailable", code);
      }
      const rendered = renderSnapshotText(snapshot);
      const scan = summarizeScans(snapshot.recallScans ?? snapshot.scans);
      const base = {
        entryCount: rendered.entryCount,
        truncated: snapshot.truncated || rendered.truncated,
        bytes: rendered.bytes,
        digest: snapshot.digest,
        scan,
      };
      if (rendered.entryCount === 0)
        return {
          preparation: { status: "empty", ...base },
          delivery: { status: "not_attempted" },
        };
      const preparation = { status: "ready" as const, ...base };
      if (!deps.deliverSnapshot) return { preparation, delivery: { status: "unsupported" } };
      // Egress: caller, grant, Memory and consent are re-checked after the awaits above.
      try {
        await assertMemoryAccess(access);
        await sessions.recallSession(access, sessionId, snapshot.digest);
      } catch {
        return { preparation, delivery: { status: "withheld" } };
      }
      try {
        const outcome = await deps.deliverSnapshot({
          agentId,
          sessionId,
          text: rendered.text,
          signal,
        });
        return { preparation, delivery: { status: outcome } };
      } catch {
        return { preparation, delivery: { status: "failed" } };
      }
    },
    /** Canonical session end only, never pane close. */
    async endSession(agentId: string, sessionId: string): Promise<void> {
      const access = await agentAccess(agentId, "project");
      if (access) sessions.closeSession(access, sessionId);
      else sessions.revokeAgent(agentId);
    },
    /** Synchronous: bot archived, grant revoked, runtime paused or Memory Off for the bot. */
    revokeAgent(agentId: string): void {
      agentEpoch.set(agentId, (agentEpoch.get(agentId) ?? 0) + 1);
      sessions.revokeAgent(agentId);
    },
    /** Synchronous: project Memory Off, consent change or project grant change. */
    revokeProject(projectId: string): void {
      projectEpoch.set(projectId, (projectEpoch.get(projectId) ?? 0) + 1);
      sessions.revokeScope({ kind: "project", projectId });
    },
    /**
     * Frozen reference text for a bot that does not exist yet, read from the bot's own memory
     * scope (one workspace per bot, shared by all of its conversations). It is placed in the
     * new conversation's instructions once, so later memory edits apply to the next one, the
     * same as a session-start snapshot. Owner authority is rechecked by `authorize`; Memory
     * Off, missing consent, a scope that cannot be proven or any failure yields "" so the bot
     * still starts without memory. The scan is advisory and is not proof of safety.
     */
    async prepareScopeSnapshotText(
      binding: ChordsMemoryBotBinding,
      authorize: () => Promise<boolean>,
    ): Promise<string> {
      if (disposed) return "";
      const own = await botOwnText(binding, authorize);
      let person = "";
      try {
        person = fenceMemoryContext(
          (await deps.personFactsText?.(async () => !disposed && (await authorize()))) ?? "",
        );
      } catch {
        person = "";
      }
      // The owner's own instructions, not reference data, so they are not fenced.
      let everyBot = "";
      try {
        everyBot =
          (await deps.everyBotInstructionsText?.(async () => !disposed && (await authorize()))) ??
          "";
      } catch {
        everyBot = "";
      }
      // The Bot's own memory first, then what the owner shares with all of their Bots.
      return [own, person, everyBot].filter(Boolean).join("\n\n");
    },
    /** Owner-side access for the review RPC; never built from agent input. */
    ownerAccess(binding: ChordsMemoryBotBinding, authorize: () => Promise<boolean>): MemoryAccess {
      return {
        scope: { kind: "project", projectId: binding.projectId },
        ownerId: binding.ownerId,
        actor: "owner",
        agentId: "owner",
        authorize,
        memoryEnabled: () => deps.memoryEnabled(binding.projectId),
      };
    },
    proposals: memory.proposals,
    dispose(): void {
      disposed = true;
      sessions.dispose();
    },
  };
}
export type ChordsMemoryMount = NonNullable<ReturnType<typeof createChordsMemoryMount>>;
