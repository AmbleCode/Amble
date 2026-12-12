import {
  CloudWorkspaceBridgeRequestSchema,
  CloudWorkspaceErrorSchema,
  cloudWorkspaceResponseSchema,
  type CloudComputer,
  type CloudEnvironment,
  type CloudEnvironmentList,
  type CloudExportStatus,
  type CloudGithubInstallIntent,
  type CloudGithubInstallationList,
  type CloudWorkspaceBridgeRequest,
  type CloudWorkspaceCatalog,
  type CloudWorkspaceConnection,
  type CloudWorkspaceList,
  type CloudWorkspaceMeter,
  type CloudWorkspaceMutationResult,
  type CloudWorkspaceUsage,
  CloudWorkspaceCheckpointBindingSchema,
  CloudCheckpointGrantsSchema,
  CloudSnapshotListSchema,
} from "@getpaseo/protocol/cloud-workspaces";
import type { z } from "zod";
import {
  createCloudWorkspacesTransport,
  CloudWorkspaceTransportError,
} from "@getpaseo/client/cloud-workspaces";
import { CloudClientError } from "./errors";
import { cloudControlEndpoint } from "./config";

export interface CloudTransportOptions {
  endpoint: string | null;
  getAccessToken(): Promise<string | null>;
  getSessionGeneration(): number;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

/** Actions that only read; a failure of one is a plain failure, never an unknown result. */
const CLOUD_READ_ACTIONS: ReadonlySet<string> = new Set([
  "catalog",
  "list",
  "meter",
  "environments",
  "github",
  "get",
  "snapshots",
  "checkpoint-grants",
  "export-status",
]);

export interface CloudResponseMap {
  github: CloudGithubInstallationList;
  "github-install": CloudGithubInstallIntent;
  "github-remove": { removed: true };
  catalog: CloudWorkspaceCatalog;
  list: CloudWorkspaceList;
  meter: CloudWorkspaceMeter;
  environments: CloudEnvironmentList;
  "environment-save": CloudEnvironment;
  "environment-delete": CloudEnvironment;
  get: CloudComputer;
  snapshots: z.infer<typeof CloudSnapshotListSchema>;
  create: CloudWorkspaceMutationResult;
  start: CloudWorkspaceMutationResult;
  stop: CloudWorkspaceMutationResult;
  resize: CloudWorkspaceMutationResult;
  delete: CloudWorkspaceMutationResult;
  reconcile: CloudWorkspaceMutationResult;
  connection: CloudWorkspaceConnection;
  budget: CloudWorkspaceUsage;
  "export-status": CloudExportStatus;
  export: CloudExportStatus;
  "export-cancel": CloudExportStatus;
  "checkpoint-binding": z.infer<typeof CloudWorkspaceCheckpointBindingSchema>;
  "checkpoint-grants": z.infer<typeof CloudCheckpointGrantsSchema>;
}

export interface CloudWorkspacesClient {
  request<T extends CloudWorkspaceBridgeRequest>(
    input: T,
    signal?: AbortSignal,
  ): Promise<CloudResponseMap[T["action"]]>;
}

export interface CloudWorkspaceBridge {
  request(input: CloudWorkspaceBridgeRequest): Promise<unknown>;
}

function failureCode(code: string, mutation: boolean): CloudClientError {
  if (code === "WEB_ACCESS_UNAVAILABLE") return new CloudClientError(code);
  // The paid Amble Cloud entitlement is missing or lapsed; existing computers are unaffected.
  if (code === "CLOUD_WORKSPACE_ENTITLEMENT")
    return new CloudClientError("CLOUD_SUBSCRIPTION_REQUIRED");
  if (/AUTH|SIGN_IN|SESSION/.test(code)) return new CloudClientError("CLOUD_AUTH_REQUIRED");
  if (/DENIED|FORBIDDEN|OWNERSHIP/.test(code)) return new CloudClientError("CLOUD_ACCESS_DENIED");
  if (/QUOTA|BUDGET/.test(code)) return new CloudClientError("CLOUD_QUOTA_EXCEEDED");
  if (/CONFLICT|REVISION|ACTIVE_TASK/.test(code)) return new CloudClientError("CLOUD_CONFLICT");
  if (/SETUP|UNCONFIGURED|CONFIGURATION/.test(code))
    return new CloudClientError("CLOUD_SETUP_REQUIRED");
  if (/REQUEST_INVALID/.test(code)) return new CloudClientError("CLOUD_REQUEST_INVALID");
  if (/UNKNOWN|RESPONSE_INVALID/.test(code) && mutation)
    return new CloudClientError("CLOUD_RESULT_UNKNOWN");
  return new CloudClientError("CLOUD_UNAVAILABLE");
}

function parseResponse(request: CloudWorkspaceBridgeRequest, value: unknown): unknown {
  const failure = CloudWorkspaceErrorSchema.safeParse(value);
  if (failure.success) {
    throw failureCode(failure.data.error.code, !CLOUD_READ_ACTIONS.has(request.action));
  }
  const result = cloudWorkspaceResponseSchema(request).safeParse(value);
  if (!result.success)
    throw new CloudClientError(
      CLOUD_READ_ACTIONS.has(request.action) ? "CLOUD_RESPONSE_INVALID" : "CLOUD_RESULT_UNKNOWN",
    );
  return result.data;
}

/** Main and HTTP transports share exactly the same request and response validation. */
export function createCloudWorkspacesBridgeClient(
  bridge: CloudWorkspaceBridge,
): CloudWorkspacesClient {
  return {
    async request<T extends CloudWorkspaceBridgeRequest>(
      input: T,
    ): Promise<CloudResponseMap[T["action"]]> {
      const parsed = CloudWorkspaceBridgeRequestSchema.safeParse(input);
      if (!parsed.success) throw new CloudClientError("CLOUD_REQUEST_INVALID");
      try {
        const value = await bridge.request(parsed.data);
        return parseResponse(parsed.data, value) as CloudResponseMap[T["action"]];
      } catch (error) {
        if (error instanceof CloudClientError) throw error;
        const code =
          error instanceof Error
            ? /\b(WEB_ACCESS_UNAVAILABLE|ACCOUNT_AUTH_REQUIRED|CLOUD_CONTROL_SETUP_REQUIRED|CLOUD_CONTROL_CONFIGURATION_INVALID|CLOUD_CONTROL_REQUEST_INVALID|CLOUD_CONTROL_UNAVAILABLE)\b/.exec(
                error.message,
              )?.[1]
            : null;
        if (code === "CLOUD_CONTROL_UNAVAILABLE")
          throw new CloudClientError("CLOUD_SETUP_REQUIRED");
        if (code) throw failureCode(code, !CLOUD_READ_ACTIONS.has(input.action));
        throw new CloudClientError(
          CLOUD_READ_ACTIONS.has(input.action) ? "CLOUD_UNAVAILABLE" : "CLOUD_RESULT_UNKNOWN",
        );
      }
    },
  };
}

export function createCloudWorkspacesClient(options: CloudTransportOptions): CloudWorkspacesClient {
  const endpoint = cloudControlEndpoint(options.endpoint ?? undefined);
  const transport = endpoint
    ? createCloudWorkspacesTransport({
        endpoint,
        fetch: options.fetch,
        timeoutMs: options.timeoutMs,
      })
    : null;
  return {
    async request<T extends CloudWorkspaceBridgeRequest>(
      input: T,
      signal?: AbortSignal,
    ): Promise<CloudResponseMap[T["action"]]> {
      const parsed = CloudWorkspaceBridgeRequestSchema.safeParse(input);
      if (!parsed.success) throw new CloudClientError("CLOUD_REQUEST_INVALID");
      if (!transport) throw new CloudClientError("CLOUD_SETUP_REQUIRED");
      const generation = options.getSessionGeneration();
      const accessToken = await options.getAccessToken().catch(() => null);
      if (generation !== options.getSessionGeneration())
        throw new CloudClientError("CLOUD_SESSION_CHANGED");
      if (!accessToken) throw new CloudClientError("CLOUD_AUTH_REQUIRED");
      try {
        const value = await transport(parsed.data, { accessToken, signal });
        if (generation !== options.getSessionGeneration())
          throw new CloudClientError("CLOUD_SESSION_CHANGED");
        return parseResponse(parsed.data, value) as CloudResponseMap[T["action"]];
      } catch (error) {
        if (generation !== options.getSessionGeneration())
          throw new CloudClientError("CLOUD_SESSION_CHANGED");
        if (error instanceof CloudClientError) throw error;
        if (error instanceof CloudWorkspaceTransportError)
          throw failureCode(error.code, !CLOUD_READ_ACTIONS.has(input.action));
        throw new CloudClientError(
          CLOUD_READ_ACTIONS.has(input.action) ? "CLOUD_UNAVAILABLE" : "CLOUD_RESULT_UNKNOWN",
        );
      }
    },
  };
}

export const createBridgeCloudWorkspacesClient = createCloudWorkspacesBridgeClient;
