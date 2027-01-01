import { getParentAddressFromLabels } from "@getpaseo/protocol/agent-labels";
import { createContext, useCallback, useContext } from "react";
import { useSessionStore } from "@/stores/session-store";
import { navigateToAgent } from "@/utils/navigate-to-agent";

export type SubagentOpenTarget =
  | {
      kind: "agent";
      serverId: string;
      agentId: string;
      /** Set by a subagent list, which knows what it lists before the agent itself is loaded. */
      listed?: boolean;
    }
  | { kind: "provider"; serverId: string; parentAgentId: string; subagentId: string };

/**
 * A surface that shows subagents in place instead of navigating to them (Bots). Returns false for
 * an agent it does not show itself, which then opens the usual way. Absent everywhere else.
 */
export type SubagentOpener = (target: SubagentOpenTarget) => boolean;

export const SubagentOpenerContext = createContext<SubagentOpener | null>(null);

export function useSubagentOpener(): SubagentOpener | null {
  return useContext(SubagentOpenerContext);
}

/** Whether this computer knows the agent as another agent's child. */
export function isKnownSubagent(serverId: string, agentId: string): boolean {
  const session = useSessionStore.getState().sessions[serverId];
  const agent = session?.agents?.get(agentId) ?? session?.agentDetails?.get(agentId);
  return Boolean(agent?.parentAgentId || getParentAddressFromLabels(agent?.labels, serverId));
}

/** A link to some agent: the surface shows it when it can, and navigation does otherwise. */
export function useOpenAgentLink(): (address: { serverId: string; agentId: string }) => void {
  const opener = useSubagentOpener();
  return useCallback(
    ({ serverId, agentId }) => {
      if (opener?.({ kind: "agent", serverId, agentId })) return;
      navigateToAgent({ serverId, agentId });
    },
    [opener],
  );
}
