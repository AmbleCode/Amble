import type {
  WorkspaceCleanupCandidate,
  WorkspaceCleanupProgressMessage,
  WorkspaceCleanupRemovePayload,
  WorkspaceCleanupRemoveProgressPayload,
  WorkspaceCleanupRemoveResult,
  WorkspaceCleanupScanPayload,
  WorkspaceCleanupScanProgressPayload,
} from "@getpaseo/protocol/workspace-cleanup";

export type {
  WorkspaceCleanupCandidate,
  WorkspaceCleanupRemovePayload,
  WorkspaceCleanupRemoveProgressPayload,
  WorkspaceCleanupRemoveResult,
  WorkspaceCleanupScanPayload,
  WorkspaceCleanupScanProgressPayload,
};

export type WorkspaceCleanupAvailability = "connected" | "disconnected" | "unknown";

export interface WorkspaceCleanupScanInput {
  requestId: string;
  projectIds?: string[];
}

export interface WorkspaceCleanupRemoveInput {
  requestId: string;
  confirm: true;
  selections: Array<{ workspaceId: string; fingerprint: string }>;
}

export interface WorkspaceCleanupRequestOptions {
  signal?: AbortSignal;
  onProgress?: (
    progress: WorkspaceCleanupScanProgressPayload | WorkspaceCleanupRemoveProgressPayload,
  ) => void;
}

/**
 * Narrow client boundary. The host/client owner adapts these calls to the
 * `workspace.cleanup.*` RPCs; this feature never imports a daemon client.
 */
export interface WorkspaceCleanupBridge {
  scan(
    input: WorkspaceCleanupScanInput,
    options?: WorkspaceCleanupRequestOptions,
  ): Promise<WorkspaceCleanupScanPayload>;
  remove(
    input: WorkspaceCleanupRemoveInput,
    options?: WorkspaceCleanupRequestOptions,
  ): Promise<WorkspaceCleanupRemovePayload>;
  cancel?(requestId: string): Promise<boolean>;
  /** Releases progress subscriptions owned by this bridge. */
  dispose?(): void;
}

/**
 * Exact public client methods the root adapter must add to `DaemonClient`.
 * These names are part of the integration contract; do not rename silently.
 */
export interface WorkspaceCleanupHostClient {
  scanWorkspaceCleanup(
    input: WorkspaceCleanupScanInput,
    options?: { timeoutMs?: number },
  ): Promise<WorkspaceCleanupScanPayload>;
  removeWorkspaceCleanup(
    input: WorkspaceCleanupRemoveInput,
    options?: { timeoutMs?: number },
  ): Promise<WorkspaceCleanupRemovePayload>;
  cancelWorkspaceCleanup?(requestId: string): Promise<boolean>;
  onWorkspaceCleanupProgress?(
    listener: (message: WorkspaceCleanupProgressMessage) => void,
  ): () => void;
}

export class WorkspaceCleanupBridgeError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceCleanupBridgeError";
  }
}
