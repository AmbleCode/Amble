import type {
  WorktreeRelationshipsErrorCode,
  WorktreeRelationshipsSnapshot,
} from "@getpaseo/protocol/worktree-relationships";

export const WORKTREE_RELATIONSHIPS_MESSAGE: Record<WorktreeRelationshipsErrorCode, string> = {
  WORKTREE_RELATIONSHIPS_DENIED:
    "This session does not have access to those workspace relationships.",
  WORKTREE_RELATIONSHIPS_INVALID: "Check the relationship kind and workspaces and try again.",
  WORKTREE_RELATIONSHIPS_SELF_EDGE: "A workspace cannot be related to itself.",
  WORKTREE_RELATIONSHIPS_HOST_ONLY_KIND:
    "That relationship is set by this computer when a workspace is created.",
  WORKTREE_RELATIONSHIPS_NOT_FOUND: "That workspace is not available in this project.",
  WORKTREE_RELATIONSHIPS_CONFLICT:
    "These relationships changed. Review the latest relationships before trying again.",
  WORKTREE_RELATIONSHIPS_LIMIT: "This computer has reached its workspace relationship limit.",
  WORKTREE_RELATIONSHIPS_UNAVAILABLE:
    "Workspace relationships could not be loaded on this computer.",
};

export class WorktreeRelationshipsFailure extends Error {
  constructor(
    public readonly code: WorktreeRelationshipsErrorCode,
    message: string = WORKTREE_RELATIONSHIPS_MESSAGE[code],
    public readonly snapshot?: WorktreeRelationshipsSnapshot,
  ) {
    super(message);
    this.name = "WorktreeRelationshipsFailure";
  }
}

export class WorktreeRelationshipsStorageError extends Error {
  readonly code = "WORKTREE_RELATIONSHIPS_UNAVAILABLE" as const;

  constructor(message: string) {
    super(message);
    this.name = "WorktreeRelationshipsStorageError";
  }
}
