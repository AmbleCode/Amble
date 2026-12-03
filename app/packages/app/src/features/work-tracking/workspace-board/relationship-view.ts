import type { WorktreeRelationshipsSnapshot } from "@getpaseo/protocol/worktree-relationships";

export interface RelationshipBadge {
  key: string;
  label: string;
  /** Other workspace id, so the view can resolve a display name. */
  otherId: string;
}

export interface RelationshipSummary {
  total: number;
  blocked: number;
  conflicts: number;
  dependencies: number;
}

export interface ProjectedRelationships {
  byWorkspace: ReadonlyMap<string, readonly RelationshipBadge[]>;
  summary: RelationshipSummary;
}

const OUTGOING: Record<string, string> = {
  depends_on: "Depends on",
  blocks: "Blocks",
  reviews: "Reviews",
  validates: "Validates",
  supersedes: "Supersedes",
  merged_into: "Merged into",
  cherry_picks_from: "Cherry-picks from",
  spawned_by: "Spawned by",
  forked_from: "Forked from",
  based_on_worktree: "Based on",
};
const INCOMING: Record<string, string> = {
  depends_on: "Needed by",
  blocks: "Blocked by",
  reviews: "Reviewed by",
  validates: "Validated by",
  supersedes: "Superseded by",
  merged_into: "Merged from",
  cherry_picks_from: "Cherry-picked by",
  spawned_by: "Spawned",
  forked_from: "Forked to",
  based_on_worktree: "Base of",
};
const SYMMETRIC: Record<string, string> = {
  conflicts_with: "Conflicts with",
  shares_context_with: "Shares context with",
};

/**
 * Badges only for workspaces this board shows. An edge touching a workspace the
 * board does not show is dropped, so a card never names a workspace the viewer
 * cannot see.
 */
export function projectRelationships(
  snapshot: WorktreeRelationshipsSnapshot | null,
  visibleIds: ReadonlySet<string>,
): ProjectedRelationships {
  const byWorkspace = new Map<string, RelationshipBadge[]>();
  const summary: RelationshipSummary = { total: 0, blocked: 0, conflicts: 0, dependencies: 0 };
  const add = (workspaceId: string, label: string, otherId: string, kind: string, side: string) => {
    const list = byWorkspace.get(workspaceId) ?? [];
    list.push({ key: `${kind}:${side}:${otherId}`, label, otherId });
    byWorkspace.set(workspaceId, list);
  };
  for (const edge of snapshot?.relationships ?? []) {
    if (!visibleIds.has(edge.fromWorkspaceId) || !visibleIds.has(edge.toWorkspaceId)) continue;
    summary.total += 1;
    if (edge.kind === "conflicts_with") summary.conflicts += 1;
    if (edge.kind === "blocks" || edge.kind === "depends_on") summary.dependencies += 1;
    if (edge.symmetric || SYMMETRIC[edge.kind]) {
      const label = SYMMETRIC[edge.kind] ?? edge.kind;
      add(edge.fromWorkspaceId, label, edge.toWorkspaceId, edge.kind, "sym");
      add(edge.toWorkspaceId, label, edge.fromWorkspaceId, edge.kind, "sym");
      continue;
    }
    add(
      edge.fromWorkspaceId,
      OUTGOING[edge.kind] ?? edge.kind,
      edge.toWorkspaceId,
      edge.kind,
      "out",
    );
    add(
      edge.toWorkspaceId,
      INCOMING[edge.kind] ?? edge.kind,
      edge.fromWorkspaceId,
      edge.kind,
      "in",
    );
    if (edge.kind === "blocks") summary.blocked += 1;
  }
  return { byWorkspace, summary };
}

export function relationshipSummaryText(summary: RelationshipSummary): string | null {
  if (summary.total === 0) return null;
  const parts = [`${summary.total} relationship${summary.total === 1 ? "" : "s"}`];
  if (summary.blocked > 0) parts.push(`${summary.blocked} blocking`);
  if (summary.conflicts > 0) {
    parts.push(`${summary.conflicts} conflict${summary.conflicts === 1 ? "" : "s"}`);
  }
  return parts.join(" · ");
}

export interface GraphNode {
  id: string;
  parentId: string | null;
  depth: number;
}

/**
 * Creation-ancestry order built from each workspace's `parentWorkspaceId`. A parent
 * outside the visible set makes its child a root; cycles and self-parents are broken
 * rather than looped on.
 */
export function buildCreationGraph(
  workspaces: readonly { id: string; parentWorkspaceId?: string | null }[],
  sortKey: (id: string) => string,
): GraphNode[] {
  const ids = new Set(workspaces.map((workspace) => workspace.id));
  const parentOf = new Map<string, string | null>();
  for (const workspace of workspaces) {
    const parent = workspace.parentWorkspaceId;
    parentOf.set(
      workspace.id,
      parent && parent !== workspace.id && ids.has(parent) ? parent : null,
    );
  }
  // Break cycles: a node whose ancestry returns to itself becomes a root.
  for (const id of ids) {
    const seen = new Set<string>([id]);
    let cursor = parentOf.get(id) ?? null;
    while (cursor) {
      if (seen.has(cursor)) {
        parentOf.set(id, null);
        break;
      }
      seen.add(cursor);
      cursor = parentOf.get(cursor) ?? null;
    }
  }
  const children = new Map<string | null, string[]>();
  for (const id of ids) {
    const parent = parentOf.get(id) ?? null;
    children.set(parent, [...(children.get(parent) ?? []), id]);
  }
  const ordered: GraphNode[] = [];
  const visit = (parent: string | null, depth: number) => {
    const list = (children.get(parent) ?? []).sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
    for (const id of list) {
      ordered.push({ id, parentId: parent, depth });
      visit(id, depth + 1);
    }
  };
  visit(null, 0);
  return ordered;
}
