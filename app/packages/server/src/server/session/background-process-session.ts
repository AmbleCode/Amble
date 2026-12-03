import { randomUUID } from "node:crypto";
import { BACKGROUND_PROCESS_DIAGNOSTIC_CODES as BACKGROUND_CODES } from "@getpaseo/protocol/errors";
import type { SessionInboundMessage, SessionOutboundMessage } from "../messages.js";
import type { AgentManager } from "../agent/agent-manager.js";
import type { ProjectRegistry, WorkspaceRegistry } from "../workspace-registry.js";
import {
  observeBackgroundProcesses,
  type CompatObservation,
} from "../../features/agent-session/background-processes/index.js";

type BackgroundMessage = Extract<
  SessionInboundMessage,
  { type: "agent.background_processes.request" | "agent.background_process.stop.request" }
>;

export interface BackgroundProcessSessionOptions {
  agentManager: AgentManager;
  workspaceRegistry: WorkspaceRegistry;
  projectRegistry: ProjectRegistry;
  /** Owner write authority is still held and the session is open. */
  canWrite(): boolean;
  emitForSource(message: SessionOutboundMessage, source?: object): void;
}

/**
 * `agent.background_processes.*` for previous releases, answered from the background work
 * inventory. Read and stop both need current Owner write access; the stop is the inventory's.
 */
export class BackgroundProcessSession {
  constructor(private readonly options: BackgroundProcessSessionOptions) {}

  dispatch(msg: SessionInboundMessage, source?: object): Promise<void> | undefined {
    if (
      msg.type !== "agent.background_processes.request" &&
      msg.type !== "agent.background_process.stop.request"
    )
      return undefined;
    return this.run(msg, source);
  }

  private async authorize(agentId: string): Promise<void> {
    const { agentManager, workspaceRegistry, projectRegistry, canWrite } = this.options;
    if (!canWrite()) throw new Error("ACCESS_DENIED");
    const agent = agentManager.getAgent(agentId);
    if (agent?.workspaceId) {
      const workspace = await workspaceRegistry.get(agent.workspaceId);
      const project = workspace?.projectId ? await projectRegistry.get(workspace.projectId) : null;
      if (
        !workspace ||
        workspace.archivedAt ||
        (workspace.projectId && (!project || project.archivedAt))
      )
        throw new Error(BACKGROUND_CODES.UNAVAILABLE);
    }
    if (!canWrite()) throw new Error("ACCESS_DENIED");
  }

  private observe(agentId: string): CompatObservation | null {
    const { agentManager } = this.options;
    const agent = agentManager.getAgent(agentId);
    if (!agent || agent.internal || ("archivedAt" in agent && agent.archivedAt)) return null;
    if (!agentManager.getAgentBackgroundWorkSummary(agentId)) return null;
    return observeBackgroundProcesses({
      agentId,
      provider: agent.provider,
      items: agentManager.listAgentBackgroundWork(agentId),
    });
  }

  private async stop(
    agentId: string,
    id: string,
    revision: string,
    authorize: () => Promise<void>,
  ) {
    const before = this.observe(agentId);
    if (!before || before.snapshot.revision !== revision || !before.byPublicId.has(id))
      throw new Error(BACKGROUND_CODES.STALE);
    const item = before.snapshot.items.find((candidate) => candidate.id === id);
    const work = before.byPublicId.get(id);
    if (!item?.canStop || !work?.stopToken) return "unsupported" as const;
    await authorize();
    await this.options.agentManager.stopAgentBackgroundWork({
      agentId,
      itemId: work.id,
      stopToken: work.stopToken,
    });
    await authorize();
    // The provider's inventory update, not this acknowledgement, proves the item ended.
    return "requested" as const;
  }

  private async run(msg: BackgroundMessage, source?: object): Promise<void> {
    const { emitForSource } = this.options;
    const authorize = () => this.authorize(msg.agentId);
    try {
      await authorize();
      if (msg.type === "agent.background_processes.request") {
        const snapshot = this.observe(msg.agentId)?.snapshot ?? {
          state: "unavailable" as const,
          revision: randomUUID(),
          items: [],
        };
        await authorize();
        emitForSource(
          {
            type: "agent.background_processes.response",
            payload: { requestId: msg.requestId, agentId: msg.agentId, snapshot, error: null },
          },
          source,
        );
        return;
      }
      const state = await this.stop(msg.agentId, msg.id, msg.revision, authorize);
      await authorize();
      emitForSource(
        {
          type: "agent.background_process.stop.response",
          payload: { requestId: msg.requestId, agentId: msg.agentId, state, error: null },
        },
        source,
      );
    } catch (error) {
      const code =
        error instanceof Error && error.message === BACKGROUND_CODES.STALE
          ? error.message
          : BACKGROUND_CODES.UNAVAILABLE;
      if (msg.type === "agent.background_processes.request")
        emitForSource(
          {
            type: "agent.background_processes.response",
            payload: {
              requestId: msg.requestId,
              agentId: msg.agentId,
              snapshot: null,
              error: code,
            },
          },
          source,
        );
      else
        emitForSource(
          {
            type: "agent.background_process.stop.response",
            payload: {
              requestId: msg.requestId,
              agentId: msg.agentId,
              state: "unknown",
              error: code,
            },
          },
          source,
        );
    }
  }
}
