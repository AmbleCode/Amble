import type { WorkspaceTabTarget } from "@/workspace-tabs/model";

/**
 * Where a subagent row sits in the tree, and the pane context it was opened from.
 *
 * A provider child is identified by the managed agent that owns it plus its own id, so opening one
 * and then opening *its* child loses nothing only if both ids travel with the request. The owning
 * provider subagent is what makes the nesting legible; without it a grandchild pane cannot say what
 * it is inside, and cannot offer a way back.
 */
export interface SubagentOpenContext {
  serverId: string;
  /** The managed agent that owns the child. Every provider child has one, at every depth. */
  parentAgentId: string;
  /** The provider child being opened. */
  subagentId: string;
  /**
   * The provider subagent that owns this child, when the child is nested. Null or absent for a direct
   * child of the managed agent.
   */
  parentSubagentId?: string | null;
}

/** The workspace tab target a context opens. */
export interface SubagentNavigationTarget {
  context: SubagentOpenContext;
  target: WorkspaceTabTarget;
}

/**
 * A provider child's tab target.
 *
 * The target carries only `(parentAgentId, subagentId)` because that is the workspace layout's tab
 * identity; adding nesting fields there would fork identity for every consumer. The parent context
 * travels beside the target instead, so callers that need it — a breadcrumb, a return path — have it
 * without the layout owning it.
 */
export function buildProviderSubagentTarget(context: SubagentOpenContext): WorkspaceTabTarget {
  return {
    kind: "provider_subagent",
    parentAgentId: context.parentAgentId,
    subagentId: context.subagentId,
  };
}

/** A navigation target for a provider child, keeping the nesting context beside it. */
export function providerSubagentNavigationTarget(
  context: SubagentOpenContext,
): SubagentNavigationTarget {
  return {
    context: {
      serverId: context.serverId,
      parentAgentId: context.parentAgentId,
      subagentId: context.subagentId,
      parentSubagentId: context.parentSubagentId ?? null,
    },
    target: buildProviderSubagentTarget(context),
  };
}

/**
 * The way back up from an opened child, when there is one level above it.
 *
 * The level above a nested child is its provider parent, which is itself just a child of the managed
 * agent. So returning to it means opening *that* one with no further parent — not the child's own
 * context repeated. A direct child returns to its managed parent conversation.
 */
export function returnPathForContext(
  context: SubagentOpenContext,
): SubagentNavigationTarget | null {
  const parentSubagentId = context.parentSubagentId;
  if (!context.parentAgentId) return null;
  if (!parentSubagentId) {
    return {
      context,
      target: { kind: "agent", agentId: context.parentAgentId },
    };
  }
  return providerSubagentNavigationTarget({
    serverId: context.serverId,
    parentAgentId: context.parentAgentId,
    subagentId: parentSubagentId,
    parentSubagentId: null,
  });
}

/**
 * Whether a panel's child list is non-empty, i.e. whether nesting is actually available here.
 *
 * Provider nesting is host-gated and the gate is applied at selection time, so a panel receives an
 * empty child list rather than a boolean. Deciding from the list means the track cannot offer a
 * child affordance for a host that does not support nesting.
 */
export function hasNestedSubagentPanel(childCount: number): boolean {
  return childCount > 0;
}
