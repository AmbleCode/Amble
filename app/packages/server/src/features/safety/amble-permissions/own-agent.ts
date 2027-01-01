import {
  isOwnersOwnAgent,
  type OwnerAgentFacts,
} from "../../cross-host/work-on-this-computer/index.js";

export interface OwnAgentFacts extends OwnerAgentFacts {
  /** A guest can write into the chat. */
  isSharedChat(agentId: string): boolean;
  /** A Bot or a Bot's helper. Others can reach Bots through chat apps. */
  isBot(agentId: string): Promise<boolean>;
}

/**
 * Whether "Amble permissions off" reaches this agent: only the owner's own. A shared chat, a
 * limited device's request, a team member's chat, a Bot and anything started from one of those
 * keep every check, so turning the switch off gives nobody else more than they had.
 */
export async function isOwnAgentForAmblePermissions(
  facts: OwnAgentFacts,
  agentId: string,
): Promise<boolean> {
  const own = isOwnersOwnAgent(
    {
      ...facts,
      isGuestTurn: (id) => facts.isGuestTurn?.(id) === true || facts.isSharedChat(id),
    },
    agentId,
  );
  return own && !(await facts.isBot(agentId));
}
