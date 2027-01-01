// Lets an agent answer its own subagents' browser cards when the owner has turned that on
// (Settings, off by default). Every other card Amble puts in a chat stays the owner's to answer.
import { resolveAgentLineage } from "../../../server/agent/agent-caller-policy.js";
import type {
  AgentPermissionResponse,
  AgentTimelineItem,
} from "../../../server/agent/agent-sdk-types.js";
import { PaseoToolInputError } from "../../../server/agent/tools/types.js";
import type { PressPrompts } from "./prompts.js";

/** How a card Amble put in a chat can be answered by the agent being told about it. */
export type HostPromptAccess = "owner-only" | "parent-may-answer";

export const OWNER_ONLY_ANSWER =
  "Only the owner can answer this request, in Amble. respond_to_permission cannot answer it.";

export interface ParentAnswersDependencies {
  serverId: string;
  /** The owner's setting, read on every answer. */
  enabled(): boolean;
  /** Whether agents are kept from writing the labels that say who started whom. */
  lineageProtected(): boolean;
  prompts: Pick<PressPrompts, "isOpen" | "ownerOnly" | "answerForParent">;
  agent(agentId: string): { labels?: Record<string, string>; title?: string | null } | null;
  savedLabels(agentId: string): Promise<Record<string, string> | undefined>;
  isSharedChat(agentId: string): boolean;
  record(agentId: string, item: AgentTimelineItem): Promise<unknown>;
  logger: {
    info(fields: object, message: string): void;
    warn(fields: object, message: string): void;
  };
}

export interface HostPromptAnswers {
  /** What to tell `callerAgentId` about a card waiting in `agentId`'s chat. */
  access(callerAgentId: string, agentId: string, requestId: string): Promise<HostPromptAccess>;
  /** Answers the card, or throws why this caller cannot. */
  answer(input: {
    callerAgentId: string | undefined;
    agentId: string;
    requestId: string;
    response: AgentPermissionResponse;
  }): Promise<void>;
}

export function createParentAnswers(deps: ParentAnswersDependencies): HostPromptAnswers {
  async function isAncestor(callerAgentId: string, agentId: string): Promise<boolean> {
    const lineage = await resolveAgentLineage({
      caller: { serverId: deps.serverId, agentId: callerAgentId },
      target: { serverId: deps.serverId, agentId },
      // A chain that leaves this computer cannot be verified here, so it ends.
      lookupLabels: async (address) =>
        address.serverId === deps.serverId
          ? (deps.agent(address.agentId)?.labels ?? (await deps.savedLabels(address.agentId)))
          : undefined,
    });
    return lineage === "descendant";
  }

  async function mayAnswer(
    callerAgentId: string | undefined,
    agentId: string,
    requestId: string,
  ): Promise<boolean> {
    return (
      Boolean(callerAgentId) &&
      deps.enabled() &&
      deps.lineageProtected() &&
      deps.prompts.isOpen(agentId, requestId) &&
      (await isAncestor(callerAgentId!, agentId))
    );
  }

  return {
    async access(callerAgentId, agentId, requestId) {
      return !deps.prompts.ownerOnly(agentId, requestId) &&
        (await mayAnswer(callerAgentId, agentId, requestId))
        ? "parent-may-answer"
        : "owner-only";
    },
    async answer({ callerAgentId, agentId, requestId, response }) {
      if (!(await mayAnswer(callerAgentId, agentId, requestId)))
        throw new PaseoToolInputError(OWNER_ONLY_ANSWER);
      const choice = response.behavior === "deny" ? "deny" : (response.selectedActionId ?? "once");
      if (choice !== "once" && choice !== "session" && choice !== "deny")
        throw new PaseoToolInputError(
          "An agent can answer only with once, session or deny. Only the owner can choose Always allow.",
        );
      // In a shared chat only the Owner's own client can allow anything.
      if (
        choice !== "deny" &&
        (deps.isSharedChat(agentId) || deps.prompts.ownerOnly(agentId, requestId))
      )
        throw new PaseoToolInputError(OWNER_ONLY_ANSWER);
      const answered = deps.prompts.answerForParent(agentId, requestId, choice);
      if (!answered)
        throw new PaseoToolInputError("This request is no longer waiting for that answer.");
      const title = deps.agent(callerAgentId!)?.title;
      const who = title ? `agent “${title}” (${callerAgentId})` : `agent ${callerAgentId}`;
      const did = {
        once: "Allowed once",
        session: "Allowed for this chat",
        deny: "Denied",
      }[choice];
      deps.logger.info(
        {
          agentId,
          requestId,
          answeredBy: callerAgentId,
          choice,
          site: answered.site,
          kind: answered.kind,
        },
        "Agent answered a subagent's browser card",
      );
      try {
        await deps.record(agentId, {
          type: "notification",
          level: "info",
          message: `${did} by parent ${who}: ${answered.title}`,
        });
      } catch (error) {
        deps.logger.warn(
          { err: error, agentId, requestId },
          "Could not note in the chat who answered a browser card",
        );
      }
    },
  };
}
