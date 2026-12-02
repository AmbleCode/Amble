export interface RoutingCallerLookup {
  /** The caller agent's owner; undefined for a local owner or an unknown agent. */
  ownerOf(
    agentId: string,
  ): { kind: "device"; principalId: string } | { kind: "daemon" } | undefined;
  /** Throws or returns null when the principal is unknown or revoked. */
  principalOf(principalId: string): {
    permissions: readonly string[];
    developer?: unknown;
  } | null;
}

/**
 * Whether an MCP caller may see the `amble-routing` provider entry. Mirrors the websocket rule:
 * a caller owned by a Developer or app-only (no workspace.write) principal never sees it. A
 * caller without a device owner is the local Owner; an unreadable principal sees nothing.
 */
export function routingEntryVisibleToCaller(
  lookup: RoutingCallerLookup,
  callerAgentId: string | undefined,
): boolean {
  const owner = callerAgentId ? lookup.ownerOf(callerAgentId) : undefined;
  if (owner?.kind !== "device") return true;
  try {
    const principal = lookup.principalOf(owner.principalId);
    return !!principal && !principal.developer && principal.permissions.includes("workspace.write");
  } catch {
    return false;
  }
}
