export interface CloudBuildScope {
  accountId: string;
  projectId: string;
  appId: string;
}

export interface CloudBuildRuntimeInput {
  /** Driver's durable idempotency key, bound to scope and artifact hash. Defaults to releaseId. */
  requestId?: string;
  releaseId: string;
  artifact: { id: string; sha256: string; sizeBytes: number };
  node: { kind: "node"; entrypoint: string; args: string[] };
  database?: { kind: "postgres" };
  visibility?: "private" | "public";
  confirmPublic?: boolean;
}

export interface CloudBuildStagingInput extends CloudBuildRuntimeInput {
  deploymentId: string;
}

/** A driver must enforce every restriction, including upload ownership and digest checking. */
export const CLOUD_BUILD_RUNTIME_POLICY = Object.freeze({
  runtime: "node22",
  nonRoot: true,
  readOnlyRoot: true,
  noHostMounts: true,
  noDockerSocket: true,
  noPrivileges: true,
  isolatedNetwork: true,
  ingress: "gateway-only",
  egress: "database-only",
  memoryMiB: 512,
  cpuMillis: 500,
  processLimit: 64,
  writableMiB: 128,
} as const);

export const CLOUD_BUILD_DATABASE_POLICY = Object.freeze({
  kind: "postgres",
  dedicated: true,
  tlsRequired: true,
  encryptedAtRest: true,
  publicPort: false,
} as const);

export interface CloudBuildOperation {
  signal: AbortSignal;
  /** Re-read at the driver's commit boundary; never cache this result. */
  isAuthorized(): boolean;
}

export interface CloudBuildRuntimeHandle {
  id: string;
  scopeKey: string;
  releaseId: string;
  /** Provider-generated immutable origin identity, globally unique across all apps. */
  deploymentId: string;
  networkId: string;
  artifactSha256: string;
  enforcedPolicy: typeof CLOUD_BUILD_RUNTIME_POLICY;
}

export interface CloudBuildDatabaseHandle {
  id: string;
  scopeKey: string;
  /** Server-side secret reference. Never expose its value in a deployment receipt. */
  credentialRef: string;
  enforcedPolicy: typeof CLOUD_BUILD_DATABASE_POLICY;
}

export interface CloudBuildRuntimeDrivers {
  artifacts: {
    /** Read-only verification of sealed upload ownership/digest and approved runtime manifest. */
    verify(
      scopeKey: string,
      input: CloudBuildStagingInput,
      operation: CloudBuildOperation,
    ): Promise<boolean>;
  };
  database: {
    /** Durable, idempotent by scopeKey. A new release must reuse the app's database. */
    ensure(
      scopeKey: string,
      policy: typeof CLOUD_BUILD_DATABASE_POLICY,
      operation: CloudBuildOperation,
    ): Promise<CloudBuildDatabaseHandle>;
  };
  containers: {
    /** Verify artifact scope/hash, unpack safely, and start fixed Node argv in isolation. */
    stage(
      scopeKey: string,
      input: CloudBuildStagingInput,
      policy: typeof CLOUD_BUILD_RUNTIME_POLICY,
      database: CloudBuildDatabaseHandle | undefined,
      operation: CloudBuildOperation,
    ): Promise<
      | { state: "staged"; handle: CloudBuildRuntimeHandle }
      | { state: "failed" }
      | { state: "unknown" }
    >;
    /** Read-only recovery by the original scope/requestId/hash; never starts another runtime. */
    lookup(
      scopeKey: string,
      input: CloudBuildStagingInput,
      operation: CloudBuildOperation,
    ): Promise<
      | { state: "staged"; handle: CloudBuildRuntimeHandle }
      | { state: "missing" }
      | { state: "unknown" }
    >;
    probe(
      handle: CloudBuildRuntimeHandle,
      timeoutMs: number,
      operation: CloudBuildOperation,
    ): Promise<boolean>;
    /** Ownership checked by scopeKey/releaseId, including network cleanup. Never deletes DBs. */
    remove(handle: CloudBuildRuntimeHandle): Promise<void>;
  };
  gateway: {
    /** Atomic promotion. Enforce exact-app live ACLs on every private HTTP/WS request.
     * TLS includes gateway-to-container transport. Never expose the raw app port.
     * A failed result guarantees no route changed; exceptions have unknown outcomes. */
    promote(
      handle: CloudBuildRuntimeHandle,
      visibility: "private" | "public",
      operation: CloudBuildOperation,
    ): Promise<CloudBuildGatewayReceipt | { state: "failed" } | { state: "unknown" }>;
    /** Read-only lookup. not_committed proves this exact deployment is not routed. */
    inspect(
      handle: CloudBuildRuntimeHandle,
      operation: CloudBuildOperation,
    ): Promise<CloudBuildGatewayReceipt | { state: "not_committed" } | { state: "unknown" }>;
    /** Revoke only this deployment and all sessions. Restore its prior active release if needed.
     * Unknown must preserve the runtime. Committed releases outlive controller disposal. */
    revoke(
      handle: CloudBuildRuntimeHandle,
      operation?: CloudBuildOperation,
    ): Promise<"revoked" | "unknown">;
  };
}

export interface CloudBuildGatewayReceipt {
  state: "committed";
  previewUrl: string;
  scopeKey: string;
  releaseId: string;
  deploymentId: string;
  tls: true;
  isolatedOrigin: true;
  access: "private" | "public";
  gatewayOnly: true;
}

export interface CloudBuildRuntimeDependencies {
  drivers: CloudBuildRuntimeDrivers;
  /** Trusted configured preview hostname, distinct from the control/auth origin. */
  previewDomain: string;
  authorize(scope: CloudBuildScope, action: "deploy" | "publish-public" | "retire"): boolean;
}

export type CloudBuildRuntimeCode =
  | "CLOUD_RUNTIME_DENIED"
  | "CLOUD_RUNTIME_INVALID"
  | "CLOUD_RUNTIME_BUSY"
  | "CLOUD_RUNTIME_UNAVAILABLE"
  | "CLOUD_RUNTIME_ISOLATION"
  | "CLOUD_RUNTIME_UNHEALTHY"
  | "CLOUD_RUNTIME_UNKNOWN"
  | "CLOUD_RUNTIME_CANCELLED";

export interface CloudBuildRuntimeResult {
  state: "ready" | "failed" | "unknown" | "cancelled" | "retired";
  code?: CloudBuildRuntimeCode;
  releaseId?: string;
  previewUrl?: string;
}
