import { CreationSnapshotSchema } from "@getpaseo/protocol/messages";

export const WORKSPACE_REQUEST_KEY_CONFLICT = "workspace_request_key_conflict";

export class WorkspaceRequestKeyConflictError extends Error {
  readonly code = WORKSPACE_REQUEST_KEY_CONFLICT;

  constructor(cause?: unknown) {
    super(
      "This request key was already used for a different chat request. Your message is safe; start a fresh chat request to continue.",
      cause === undefined ? undefined : { cause },
    );
    this.name = "WorkspaceRequestKeyConflictError";
  }
}

export function isWorkspaceRequestKeyConflict(error: unknown): boolean {
  let current = error;
  const visited = new Set<Error>();
  while (current instanceof Error && !visited.has(current)) {
    if (
      current instanceof WorkspaceRequestKeyConflictError ||
      current.message.includes(WORKSPACE_REQUEST_KEY_CONFLICT)
    ) {
      return true;
    }
    visited.add(current);
    current = current.cause;
  }
  return false;
}

/** Only a host-confirmed startup failure permits a distinct creation attempt. */
export function canRetryWithoutInstance(error: Error): boolean {
  const parsed = CreationSnapshotSchema.safeParse(error.cause);
  return Boolean(
    parsed.success &&
    parsed.data.phase === "failed" &&
    parsed.data.failedStage === "agent" &&
    parsed.data.outcomeUnknown === false &&
    !parsed.data.agent,
  );
}
