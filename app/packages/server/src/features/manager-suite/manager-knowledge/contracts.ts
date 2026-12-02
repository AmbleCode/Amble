import type {
  ManagerScope,
  ManagerSelectedSource,
  ManagerSourceEvidence,
} from "@getpaseo/protocol/manager";

export interface ManagerKnowledgeAuthority {
  assertCurrent(): void;
  recheck(): Promise<void>;
}

export interface ManagerKnowledgeRequest {
  taskId: string;
  proposalRevision: number;
  manifestRevision: number;
  /** An explicit page of the trusted selected manifest, never an arbitrary path/link. */
  sourceIds: readonly string[];
  signal?: AbortSignal;
}

export interface ManagerKnowledgeSelection extends ManagerKnowledgeAuthority {
  scope: ManagerScope;
  hostId: string;
  manifestRevision: number;
  sources: readonly ManagerSelectedSource[];
}

export interface ManagerKnowledgeSourceAuthority extends ManagerKnowledgeAuthority {
  role: "owner" | "developer" | "viewer";
  permissions: readonly string[];
  /** Required for connector reads; changes when credentials/access are replaced or removed. */
  connectionGeneration?: string;
}

export interface ManagerKnowledgePorts {
  captureSelection(request: ManagerKnowledgeRequest): Promise<ManagerKnowledgeSelection>;
  authorizeSource(
    source: ManagerSelectedSource,
    request: ManagerKnowledgeRequest,
    selection: ManagerKnowledgeSelection,
  ): Promise<ManagerKnowledgeSourceAuthority>;
  readLocal(
    source: Extract<ManagerSelectedSource, { kind: "local" }>,
    options: { maxBytes: number; signal?: AbortSignal },
  ): Promise<{ bytes: Uint8Array; revision: string; modifiedAt: string }>;
  readConnector(
    source: Extract<ManagerSelectedSource, { kind: "connector" }>,
    options: { signal?: AbortSignal },
  ): Promise<{
    provider: string;
    url: string;
    markdown: string;
    title: string;
    truncated: boolean;
  }>;
  /** Final synchronous fence for the freshly re-read source revision/connection generation. */
  assertSnapshotCurrent(source: ManagerSelectedSource, evidence: ManagerSourceEvidence): void;
  now?(): Date;
}

export type ManagerKnowledgeAvailability = ManagerSourceEvidence["availability"];

/** Fixed diagnostics only. Raw filesystem/connector/decoder errors never leave their owners. */
export class ManagerKnowledgeError extends Error {
  readonly code = "MANAGER_SOURCE_UNAVAILABLE";
  constructor(public readonly availability: ManagerKnowledgeAvailability) {
    super("MANAGER_SOURCE_UNAVAILABLE");
    this.name = "ManagerKnowledgeError";
  }
}

export interface ManagerExtractedPassages {
  passages: ManagerSourceEvidence["passages"];
  limited: boolean;
}
