import { useEffect, useState } from "react";
import {
  WorktreeRelationshipsRequestSchema,
  WorktreeRelationshipsSnapshotSchema,
  type WorktreeRelationshipsRequest,
  type WorktreeRelationshipsResult,
  type WorktreeRelationshipsSnapshot,
} from "@getpaseo/protocol/worktree-relationships";

/** Narrow client shape. The host adds this method when it advertises the capability. */
export interface WorktreeRelationshipsClient {
  worktreeRelationships(
    request: WorktreeRelationshipsRequest,
  ): Promise<WorktreeRelationshipsResult>;
}

export function isWorktreeRelationshipsClient(
  client: unknown,
): client is WorktreeRelationshipsClient {
  return (
    !!client &&
    typeof client === "object" &&
    "worktreeRelationships" in client &&
    typeof (client as WorktreeRelationshipsClient).worktreeRelationships === "function"
  );
}

export interface WorktreeRelationshipsPorts {
  supports(): boolean;
  request(request: WorktreeRelationshipsRequest): Promise<WorktreeRelationshipsResult>;
  newRequestId(): string;
}

/** Null on every unsupported or failing path: relationships are optional decoration. */
export async function fetchRelationships(
  ports: WorktreeRelationshipsPorts | undefined,
  projectId: string,
): Promise<WorktreeRelationshipsSnapshot | null> {
  if (!ports || !projectId || !ports.supports()) return null;
  const request = WorktreeRelationshipsRequestSchema.safeParse({
    type: "worktree_relationships_request",
    requestId: ports.newRequestId(),
    action: { op: "snapshot", projectId },
  });
  if (!request.success) return null;
  try {
    const result = await ports.request(request.data);
    if (result.kind === "error") return null;
    const snapshot = WorktreeRelationshipsSnapshotSchema.safeParse(result.snapshot);
    return snapshot.success && snapshot.data.projectId === projectId ? snapshot.data : null;
  } catch {
    return null;
  }
}

/** Re-reads when the board revision changes; clears when inactive or unsupported. */
export function useWorktreeRelationships(
  ports: WorktreeRelationshipsPorts | undefined,
  projectId: string,
  active: boolean,
  refreshKey: string,
): WorktreeRelationshipsSnapshot | null {
  const [snapshot, setSnapshot] = useState<WorktreeRelationshipsSnapshot | null>(null);
  useEffect(() => {
    if (!active || !ports || !projectId) {
      setSnapshot(null);
      return;
    }
    let canceled = false;
    void (async () => {
      const next = await fetchRelationships(ports, projectId);
      if (!canceled) setSnapshot(next);
    })();
    return () => {
      canceled = true;
    };
  }, [ports, projectId, active, refreshKey]);
  return snapshot;
}
