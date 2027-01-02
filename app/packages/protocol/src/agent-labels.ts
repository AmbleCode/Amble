// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentAddress } from "./addresses.js";
import { currentLabelKey } from "./amble-labels.js";
export const PARENT_SERVER_ID_LABEL = "amble.parent-server-id";
export const PARENT_AGENT_ID_LABEL = "amble.parent-agent-id";
export const AUTOMATIC_KEY_ORDER_LABEL = "amble.keys.order";
const OPEN_AGENT_TAB_LABEL_PREFIX = "amble.open-agent-tab.";

export function getOpenAgentTabLabel(clientId: string): string {
  return `${OPEN_AGENT_TAB_LABEL_PREFIX}${clientId}`;
}

export function isOpenAgentTabLabel(label: string): boolean {
  // Either spelling: the earlier one is kept beside the current one and is a tab label too.
  return currentLabelKey(label).startsWith(OPEN_AGENT_TAB_LABEL_PREFIX);
}

export interface AgentLabelSource {
  labels?: Record<string, unknown> | null;
}

/** Older agents and malformed metadata retain the original provider order. */
export function getAutomaticKeyOrder(labels: AgentLabelSource["labels"]): string[] {
  const value = labels?.[AUTOMATIC_KEY_ORDER_LABEL];
  if (typeof value !== "string" || value.length > 21000) return [];
  try {
    const ids: unknown = JSON.parse(value);
    return Array.isArray(ids) &&
      ids.length <= 100 &&
      ids.every((id) => typeof id === "string" && id.length > 0 && id.length <= 200)
      ? [...new Set(ids as string[])]
      : [];
  } catch {
    return [];
  }
}

/** Only supplied eligible keys can be ordered; new keys follow saved priorities. */
export function orderAutomaticKeys<T extends { id: string }>(
  keys: readonly T[],
  order: readonly string[] = [],
): T[] {
  const remaining = new Map(keys.map((key) => [key.id, key]));
  const ordered: T[] = [];
  for (const id of order) {
    const key = remaining.get(id);
    if (key) {
      ordered.push(key);
      remaining.delete(id);
    }
  }
  return [...ordered, ...remaining.values()];
}

export function getParentAgentIdFromLabels(labels: Record<string, unknown> | null | undefined) {
  const parentAgentId = labels?.[PARENT_AGENT_ID_LABEL];
  return typeof parentAgentId === "string" && parentAgentId.trim().length > 0
    ? parentAgentId.trim()
    : null;
}

export function isDelegatedAgent(agent: AgentLabelSource): boolean {
  return getParentAgentIdFromLabels(agent.labels) !== null;
}

export function hasOpenAgentTab(labels: Record<string, unknown> | null | undefined): boolean {
  return Object.entries(labels ?? {}).some(
    ([label, value]) => isOpenAgentTabLabel(label) && value === "true",
  );
}

// Absent parent server label means the same host.
export function getParentAddressFromLabels(
  labels: Record<string, unknown> | null | undefined,
  serverId: string,
): AgentAddress | null {
  const agentId = getParentAgentIdFromLabels(labels);
  if (!agentId) return null;
  const parentServerId = labels?.[PARENT_SERVER_ID_LABEL];
  return {
    serverId:
      typeof parentServerId === "string" && parentServerId.trim()
        ? parentServerId.trim()
        : serverId,
    agentId,
  };
}
export function parentAddressLabels(parent: AgentAddress): Record<string, string> {
  return { [PARENT_AGENT_ID_LABEL]: parent.agentId, [PARENT_SERVER_ID_LABEL]: parent.serverId };
}
