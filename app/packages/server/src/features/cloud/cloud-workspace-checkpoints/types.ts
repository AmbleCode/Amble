export interface CheckpointScope {
  readonly principalId: string;
  readonly projectId: string;
  readonly workspaceId: string;
  readonly cloudComputerId: string;
}

export type CheckpointOperation = "read" | "capture" | "upload" | "download" | "restore";

/** Metadata only. Restoring a checkpoint never checks out a branch or resets the index. */
export interface CheckpointGitState {
  readonly head: string | null;
  readonly branch: string | null;
  readonly dirty: boolean;
  readonly statusHash: string;
}

/** References canonical history owned elsewhere; never a native provider resume handle. */
export interface CheckpointContinuation {
  readonly agentId: string;
  readonly historyRevision: string;
  readonly summary: string;
}

export interface CheckpointContinuationReference {
  readonly agentId: string;
  readonly historyRevision: string;
  readonly summarySha256: string;
  readonly summaryBytes: number;
}

export interface CheckpointFile {
  readonly path: string;
  /** null explicitly records an absent file, including reviewed deletions. */
  readonly sha256: string | null;
  readonly bytes: number;
}

export interface CheckpointManifest {
  readonly version: 1;
  readonly scope: CheckpointScope;
  readonly createdAt: string;
  readonly parentRevision: string | null;
  readonly git: CheckpointGitState;
  readonly continuation: CheckpointContinuationReference | null;
  readonly files: readonly CheckpointFile[];
  readonly totalBytes: number;
}

/** Private storage/transport contract. Public reviews never include contentBase64. */
export interface CheckpointBundle {
  readonly revision: string;
  readonly manifest: CheckpointManifest;
  readonly contents: Readonly<Record<string, string>>;
  readonly continuationText: string | null;
}

export interface CheckpointRead {
  readonly content: Uint8Array;
  readonly revision: string;
}

/** Issued by the admitted host grant owner, pinned to its actor/project/root epoch. */
export interface CheckpointRestoreAuthority {
  readonly signal: AbortSignal;
  /** Synchronous live proof; revocation/regrant must not revive an earlier epoch. */
  current(): boolean;
  dispose(): void;
}

export type CheckpointWriteAuthorization = (() => Promise<boolean>) & {
  /** Missing proof is unsupported, never an implicit legacy write grant. */
  readonly current?: () => boolean;
};

/** Implementations must retain the approved-project filesystem gateway and live write fence. */
export interface CheckpointFilesystem {
  identity(scope: CheckpointScope): Promise<string>;
  read(scope: CheckpointScope, relativePath: string): Promise<CheckpointRead | null>;
  git(scope: CheckpointScope): Promise<CheckpointGitState>;
  apply(input: {
    scope: CheckpointScope;
    path: string;
    content: Uint8Array | null;
    expectedRevision: string | null;
    authorize: CheckpointWriteAuthorization;
  }): Promise<"applied" | "conflict" | "denied">;
}

export interface CheckpointSyncReceipt {
  readonly revision: string;
  readonly syncedAt: string;
}

export interface CheckpointStore {
  put(bundle: CheckpointBundle): Promise<void>;
  get(revision: string): Promise<CheckpointBundle | null>;
  getSync(scope: CheckpointScope): Promise<CheckpointSyncReceipt | null>;
  setSync(scope: CheckpointScope, receipt: CheckpointSyncReceipt): Promise<void>;
}

/** Adapters authenticate the exact scope; put is idempotent by content revision. */
export interface CheckpointTransport {
  put(scope: CheckpointScope, bundle: CheckpointBundle): Promise<{ revision: string }>;
  get(scope: CheckpointScope, revision: string): Promise<CheckpointBundle>;
  /** Optional read of the broker's durable latest revision; it may still be the source. */
  latest?(scope: CheckpointScope): Promise<CheckpointSyncReceipt | null>;
}

export interface CheckpointReview {
  readonly reviewId: string;
  readonly revision: string;
  readonly manifest: CheckpointManifest;
  readonly expiresAt: string;
}

export interface CheckpointReturnFile {
  readonly path: string;
  readonly departureHash: string | null;
  readonly localHash: string | null;
  readonly cloudHash: string | null;
  readonly action: "unchanged" | "apply" | "conflict";
}

export interface CheckpointReturnReview {
  readonly reviewId: string;
  readonly departureRevision: string;
  readonly returnRevision: string;
  readonly localGit: CheckpointGitState;
  readonly cloudGit: CheckpointGitState;
  readonly gitConflict: boolean;
  readonly files: readonly CheckpointReturnFile[];
  readonly expiresAt: string;
}

export interface CheckpointReturnResult {
  readonly status: "applied" | "partial" | "conflict";
  readonly applied: readonly string[];
  readonly conflicts: readonly string[];
  readonly failed: readonly string[];
  readonly code?: string;
}
