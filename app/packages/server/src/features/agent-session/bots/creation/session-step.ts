import { randomUUID } from "node:crypto";
import { BotCreationIntentSchema, type BotCreationIntent } from "@getpaseo/protocol/bot-creation";
import type { BotConnectionTarget } from "@getpaseo/protocol/bot-connections";
import type { BotsOwnerAccess, BotsSessionServices } from "../session/index.js";

/** The parts of a create request this step reads. */
export interface BotsCreationRequest {
  bot?: BotCreationIntent;
  /** An id chosen by the client; a Bot chat's id is chosen by this host. */
  agentId?: string;
  callerAgentId?: string;
  crossHostOrchestration?: boolean;
  internal?: boolean;
  taskMode?: string;
  /** A request that cuts or adopts its own worktree; a Bot chat never does. */
  worktree?: unknown;
  worktreeName?: string;
  git?: unknown;
}

export interface BotsCreationStepPorts {
  services(): BotsSessionServices["creation"];
  /** The session may still run Owner-only Bot work (creation and pages). */
  allowed(): boolean;
  access(): BotsOwnerAccess;
  callerId(): string;
  signal(): AbortSignal;
  /**
   * The prepared workspace still exists. Provider admission for another computer is checked by the
   * session before this step.
   */
  workspaceReady(workspaceId: string): Promise<boolean>;
  /** Archives the agent just made for a Bot chat that could not be connected. */
  discard(agentId: string): Promise<void>;
  /** Told before the chat exists, so it is treated as this Bot's from its first instructions. */
  planned?(agentId: string, dotId: string): void;
  /** The computer's log: where a chat that could not be archived is recorded. */
  logger: { error(detail: object, message: string): void };
}

/** What the session runs around agent creation for a Bot chat started in the app. */
export interface BotsCreationPlan {
  /** The id the new agent must be created with, so the reservation names it. */
  agentId: string;
  /** Before the agent exists: reserves its Bot connections, or creation stops. */
  reserve(): Promise<void>;
  /** After the provider session exists, before the first prompt: connects it, or no prompt is sent. */
  admit(agentId: string): Promise<void>;
}

/**
 * The host step between a Bot chat started in the app and its first prompt (restored from 0.1.11,
 * ADR-0360). A request with `bot` is an explicit Owner workflow: it is refused, never downgraded to an
 * ordinary chat, when the host or connection cannot run it, or when an agent, another computer or a
 * Manager task asked for it.
 */
export function createBotsCreationStep(ports: BotsCreationStepPorts) {
  const allowed = (signal = ports.signal()) =>
    !!ports.services() && ports.allowed() && !signal.aborted;
  const deny = (): never => {
    throw new Error("BOT_CREATION_DENIED");
  };
  const assertChatRequest = (request: BotsCreationRequest, signal = ports.signal()) => {
    if (
      request.bot &&
      (!allowed(signal) ||
        request.agentId ||
        request.callerAgentId ||
        request.crossHostOrchestration ||
        request.internal ||
        request.worktree ||
        request.worktreeName ||
        request.git ||
        request.taskMode === "manager")
    )
      deny();
  };
  return {
    /**
     * Refuses a Bot chat that this step will not make. The session asks before it cuts a worktree
     * or makes a workspace for the request, so a refusal leaves neither behind.
     */
    assertChat(request: BotsCreationRequest): void {
      assertChatRequest(request);
    },
    /**
     * A new workspace whose first chat is a Bot chat: refused before the workspace is made when an
     * agent asked for it, it cuts a worktree, or it names its own agent id.
     */
    assertWorkspace(request: {
      agent?: BotsCreationRequest;
      callerAgentId?: string;
      source: { kind: string };
    }): void {
      const agent = request.agent;
      if (
        agent?.bot &&
        (!allowed() ||
          agent.agentId ||
          request.callerAgentId ||
          agent.callerAgentId ||
          agent.crossHostOrchestration ||
          agent.internal ||
          request.source.kind === "worktree")
      )
        deny();
    },
    /**
     * Every chat passes through: an ordinary chat gets its requested id and a no-op admission; a Bot
     * chat is reserved here, before the agent exists.
     */
    async prepare(
      request: BotsCreationRequest,
      agentId: string | undefined,
      workspaceId: string,
    ): Promise<{ agentId: string | undefined; admit(agentId: string): Promise<void> }> {
      const plan = this.plan(request, agentId, workspaceId);
      if (!plan) return { agentId, admit: async () => {} };
      await plan.reserve();
      return plan;
    },
    plan(
      request: BotsCreationRequest,
      agentId: string | undefined,
      workspaceId: string,
    ): BotsCreationPlan | null {
      if (!request.bot) return null;
      // The requesting connection's signal, held for this creation: the session can only name it
      // while it is handling the request, and the checks below may run later.
      const signal = ports.signal();
      const stillAllowed = () => allowed(signal);
      assertChatRequest(request, signal);
      const intent = BotCreationIntentSchema.parse(request.bot);
      const target: BotConnectionTarget = {
        agentId: agentId ?? randomUUID(),
        workspaceId,
        dotId: intent.dotId,
      };
      ports.planned?.(target.agentId, intent.dotId);
      return {
        agentId: target.agentId,
        reserve: async () => {
          if (!intent.managedConnections) return;
          if (!stillAllowed()) deny();
          await ports.services()!.reserve(
            {
              ownerId: "owner",
              callerId: ports.callerId(),
              actor: "owner",
              authorize: async () => stillAllowed(),
              authorizePreparedWorkspace: async (prepared) =>
                prepared.agentId === target.agentId &&
                prepared.workspaceId === target.workspaceId &&
                prepared.dotId === target.dotId &&
                stillAllowed() &&
                (await ports.workspaceReady(target.workspaceId)) &&
                stillAllowed(),
            },
            target,
          );
        },
        admit: async (createdId) => {
          try {
            if (createdId !== target.agentId || !stillAllowed()) deny();
            await ports.services()!.admit(ports.access(), target, intent, signal);
          } catch (error) {
            // No chat is meant to be left that could run without its Bot connections. The
            // connecting error is what the person is told; a chat that could not be archived stays,
            // so it is recorded.
            await ports.discard(createdId).catch((err: unknown) => {
              ports.logger.error(
                { err, agentId: createdId, code: "BOT_CREATION_ARCHIVE_FAILED" },
                "A Bot chat that could not be connected could not be archived",
              );
            });
            throw error;
          }
        },
      };
    },
  };
}
