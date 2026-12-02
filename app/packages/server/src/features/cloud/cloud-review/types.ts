/** Control-plane identity. Never accepted from a request body; the route derives it. */
export interface CloudReviewScope {
  readonly accountId: string;
  readonly projectId: string;
  readonly cloudComputerId: string;
}

/** Ownership and lifecycle as the control plane sees it. Null means foreign or unknown. */
export interface CloudReviewComputerAccess {
  readonly accountId: string;
  readonly projectId: string;
  readonly state: "running" | "stopped" | "pending" | "closed" | "revoked" | "unknown";
}

export interface CloudReviewAuthorityPort {
  /** Reuses the control plane's account/instance-ownership checks. Must not start the computer. */
  resolve(scope: CloudReviewScope): Promise<CloudReviewComputerAccess | null>;
}

/** The departure checkpoint the cloud computer was materialized from. */
export interface CloudReviewBaselinePort {
  /** Null when no departure checkpoint exists. Hashes are lowercase hex sha256. */
  get(scope: CloudReviewScope): Promise<{
    readonly revision: string;
    readonly files: Readonly<Record<string, string>>;
  } | null>;
  /** Base bytes for a path, for unified diffs. Null when the base has no such file. */
  read(scope: CloudReviewScope, path: string): Promise<Uint8Array | null>;
}

export interface CloudReviewRuntimeEntry {
  /** Relative to the cloud project root, "/" separated. */
  readonly path: string;
  readonly kind: "file" | "symlink" | "other";
  readonly size: number;
  readonly sha256: string | null;
}

/**
 * Read-only access to the cloud computer's project tree through the runtime/broker.
 * Implementations must stay inside the project root, must not follow links, and must
 * never start a stopped computer. No write operation exists on this port.
 */
export interface CloudReviewRuntimePort {
  list(scope: CloudReviewScope, signal: AbortSignal): Promise<readonly CloudReviewRuntimeEntry[]>;
  read(
    scope: CloudReviewScope,
    path: string,
    maxBytes: number,
    signal: AbortSignal,
  ): Promise<{
    readonly kind: "file" | "symlink" | "other";
    readonly bytes: Uint8Array;
    readonly size: number;
  } | null>;
}

export interface CloudReviewScannerPort {
  scan(input: {
    path: string;
    text: string;
  }): Promise<{ readonly flagged: boolean; readonly note?: string }>;
}

export type CloudReviewChangeStatus = "created" | "modified" | "deleted";

export interface CloudReviewChange {
  readonly path: string;
  readonly status: CloudReviewChangeStatus | "withheld" | "unsafe";
  /** Present for withheld/unsafe paths to say what they would have been. */
  readonly wouldBe?: CloudReviewChangeStatus;
  readonly size: number;
  /** Omitted for withheld and unsafe paths. */
  readonly sha256?: string | null;
  readonly baseSha256?: string | null;
}

export interface CloudReviewList {
  readonly baseRevision: string;
  readonly changes: readonly CloudReviewChange[];
  readonly truncated: boolean;
  /** Runtime entries skipped for an unsafe path (traversal, control characters). */
  readonly omitted: number;
}

export type CloudReviewContentState =
  | "ok"
  | "withheld"
  | "unsafe"
  | "binary"
  | "too_large"
  | "not_changed"
  | "changed_since_list";

export interface CloudReviewContent {
  readonly path: string;
  readonly state: CloudReviewContentState;
  readonly change?: CloudReviewChangeStatus;
  readonly size?: number;
  readonly sha256?: string | null;
  /** Unified diff against the departure checkpoint, or full text for created files. */
  readonly diff?: string;
  readonly text?: string;
  readonly truncated?: boolean;
  readonly advisory?: {
    readonly status: "clear" | "flagged" | "unavailable";
    readonly note?: string;
  };
}

export interface CloudReviewOptions {
  readonly maxEntries: number;
  readonly maxPathsPerRead: number;
  readonly maxFileBytes: number;
  readonly maxResponseBytes: number;
  readonly maxDiffLines: number;
}
