import {
  WORKTREE_RELATIONSHIP_KINDS,
  type WorktreeRelationship,
  type WorktreeRelationshipKind,
  type WorktreeRelationshipsSnapshot,
} from "@getpaseo/protocol/worktree-relationships";

export type WorktreeRelationshipDirection = "outgoing" | "incoming" | "symmetric";

export interface WorkspaceRelationshipView {
  kind: WorktreeRelationshipKind;
  direction: WorktreeRelationshipDirection;
  otherWorkspaceId: string;
  origin: WorktreeRelationship["origin"];
  createdAt: string;
}

export interface WorkspaceRelationshipCounts {
  total: number;
  byKind: Partial<Record<WorktreeRelationshipKind, number>>;
}

const KIND_ORDER = new Map<string, number>(WORKTREE_RELATIONSHIP_KINDS.map((k, i) => [k, i]));

/** Stable order: kind, then from, then to, then creation time. */
export function compareWorktreeRelationships(
  left: WorktreeRelationship,
  right: WorktreeRelationship,
): number {
  return (
    (KIND_ORDER.get(left.kind) ?? 0) - (KIND_ORDER.get(right.kind) ?? 0) ||
    left.fromWorkspaceId.localeCompare(right.fromWorkspaceId) ||
    left.toWorkspaceId.localeCompare(right.toWorkspaceId) ||
    left.createdAt.localeCompare(right.createdAt)
  );
}

/** Every edge touching the workspace, symmetric edges reported from both ends. */
export function relationshipsForWorkspace(
  snapshot: Pick<WorktreeRelationshipsSnapshot, "relationships">,
  workspaceId: string,
): WorkspaceRelationshipView[] {
  const touching = snapshot.relationships
    .filter((edge) => edge.fromWorkspaceId === workspaceId || edge.toWorkspaceId === workspaceId)
    .sort(compareWorktreeRelationships);
  return touching.map((edge) => {
    const isFrom = edge.fromWorkspaceId === workspaceId;
    let direction: WorktreeRelationshipDirection = "incoming";
    if (edge.symmetric) direction = "symmetric";
    else if (isFrom) direction = "outgoing";
    return {
      kind: edge.kind,
      direction,
      otherWorkspaceId: isFrom ? edge.toWorkspaceId : edge.fromWorkspaceId,
      origin: edge.origin,
      createdAt: edge.createdAt,
    };
  });
}

/** Counts per workspace; every edge counts once for each of its two ends. */
export function relationshipCountsByWorkspace(
  snapshot: Pick<WorktreeRelationshipsSnapshot, "relationships">,
): Map<string, WorkspaceRelationshipCounts> {
  const counts = new Map<string, WorkspaceRelationshipCounts>();
  const bump = (workspaceId: string, kind: WorktreeRelationshipKind) => {
    const entry = counts.get(workspaceId) ?? { total: 0, byKind: {} };
    entry.total += 1;
    entry.byKind[kind] = (entry.byKind[kind] ?? 0) + 1;
    counts.set(workspaceId, entry);
  };
  for (const edge of snapshot.relationships) {
    bump(edge.fromWorkspaceId, edge.kind);
    bump(edge.toWorkspaceId, edge.kind);
  }
  return counts;
}
