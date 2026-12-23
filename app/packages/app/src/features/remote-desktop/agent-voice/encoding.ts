import type { VoiceAgentTarget } from "./targets";

/** Store selectors return strings, so constant agent updates do not re-render the viewer. */
export function encodeTarget(target: VoiceAgentTarget): string {
  return JSON.stringify([target.serverId, target.agentId, target.title]);
}

export function decodeTarget(encoded: string): VoiceAgentTarget {
  const [serverId, agentId, title] = JSON.parse(encoded) as [string, string, string];
  return { serverId, agentId, title, lastActivityAt: 0 };
}
