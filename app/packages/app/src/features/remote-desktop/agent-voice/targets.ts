import type { Agent } from "@/stores/session-store";

export interface VoiceAgentRef {
  serverId: string;
  agentId: string;
}

export interface VoiceAgentTarget extends VoiceAgentRef {
  title: string;
  lastActivityAt: number;
}

const MAX_TARGETS = 12;

type Sessions = Record<string, { agents: ReadonlyMap<string, Agent> } | undefined>;

function toTarget(serverId: string, agent: Agent): VoiceAgentTarget {
  return {
    serverId,
    agentId: agent.id,
    title: agent.title?.trim() ?? "",
    lastActivityAt: agent.lastActivityAt.getTime(),
  };
}

function isChat(agent: Agent): boolean {
  return !agent.archivedAt && !agent.background && !agent.parentAgentId;
}

/** The chat shown by one workspace tab, if it shows one. */
export function agentOfTab(
  serverId: string,
  tabs: readonly { tabId: string; target: { kind: string; agentId?: string } }[],
  tabId: string,
): VoiceAgentRef | null {
  const target = tabs.find((tab) => tab.tabId === tabId)?.target;
  return target?.kind === "agent" && target.agentId ? { serverId, agentId: target.agentId } : null;
}

/** The chats a person can pick to talk to, newest activity first, across connected computers. */
export function listVoiceTargets(sessions: Sessions): VoiceAgentTarget[] {
  const targets: VoiceAgentTarget[] = [];
  for (const [serverId, session] of Object.entries(sessions)) {
    for (const agent of session?.agents.values() ?? []) {
      if (isChat(agent)) targets.push(toTarget(serverId, agent));
    }
  }
  return targets
    .sort((left, right) => right.lastActivityAt - left.lastActivityAt)
    .slice(0, MAX_TARGETS);
}

/**
 * The first candidate that still names a chat. A person's own pick comes first, then the chat the
 * viewer was opened from. Nothing is guessed: with no live candidate the person chooses.
 */
export function resolveVoiceTarget(
  sessions: Sessions,
  candidates: readonly (VoiceAgentRef | null | undefined)[],
): VoiceAgentTarget | null {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const agent = sessions[candidate.serverId]?.agents.get(candidate.agentId);
    if (agent && !agent.archivedAt) return toTarget(candidate.serverId, agent);
  }
  return null;
}
