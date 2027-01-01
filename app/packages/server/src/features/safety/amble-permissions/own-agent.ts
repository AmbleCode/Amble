import {
  isOwnersOwnAgent,
  type OwnerAgentFacts,
} from "../../cross-host/work-on-this-computer/index.js";

export interface OwnAgentFacts extends OwnerAgentFacts {
  /** A guest can write into the chat. */
  isSharedChat(agentId: string): boolean;
}

/**
 * Whether "Amble permissions off" reaches this agent: only the owner's own, the owner's Bots
 * included. A shared chat, a limited device's request, a team member's chat, a chat somebody else
 * has written into (a chat app, a connected service) and anything started from one of those keep
 * every check, so turning the switch off gives nobody else more than they had.
 */
export function isOwnAgentForAmblePermissions(facts: OwnAgentFacts, agentId: string): boolean {
  return isOwnersOwnAgent(
    {
      ...facts,
      isGuestTurn: (id) => facts.isGuestTurn?.(id) === true || facts.isSharedChat(id),
    },
    agentId,
  );
}
