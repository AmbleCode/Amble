export class WorkspaceCleanupCancelledError extends Error {
  constructor() {
    super("Workspace cleanup was cancelled");
    this.name = "WorkspaceCleanupCancelledError";
  }
}

export class WorkspaceCleanupInvalidSelectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WorkspaceCleanupInvalidSelectionError";
  }
}

/**
 * The client's cleanup authority was revoked while a scan or removal was in
 * flight. It is distinct from cancellation: the remaining work must stop even
 * though the user did not ask it to.
 */
export class WorkspaceCleanupDeniedError extends Error {
  constructor() {
    super("Workspace cleanup authority was revoked");
    this.name = "WorkspaceCleanupDeniedError";
  }
}
