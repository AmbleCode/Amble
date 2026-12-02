import {
  CloudCheckpointCommitSchema,
  CloudCheckpointHostRequestSchema,
  CloudCheckpointReturnResultSchema,
  CloudCheckpointReturnReviewSchema,
  CloudCheckpointReviewSchema,
  CloudCheckpointStatusReportSchema,
  CloudCheckpointSyncReceiptSchema,
  CloudProjectSyncReportSchema,
  type CloudCheckpointHostRequest,
  type CloudCheckpointReturnResult,
  type CloudCheckpointReturnReview,
  type CloudCheckpointReview,
  type CloudCheckpointStatusReport,
  type CloudCheckpointScope,
  type CloudProjectSyncReport,
} from "@getpaseo/protocol/cloud-workspace-checkpoints";
import type { z } from "zod";
import {
  CloudCheckpointSessionResultSchema,
  type CloudCheckpointSessionResult,
} from "@getpaseo/protocol/messages";

export type CloudCheckpointAction = CloudCheckpointHostRequest["action"];
export interface CloudCheckpointResponses {
  bind: Extract<CloudCheckpointSessionResult, { action: "bind" }>["data"];
  status: CloudCheckpointStatusReport;
  prepare: CloudCheckpointReview;
  commit: z.infer<typeof CloudCheckpointCommitSchema>;
  upload: z.infer<typeof CloudCheckpointSyncReceiptSchema>;
  download: z.infer<typeof CloudCheckpointCommitSchema>;
  "return.prepare": CloudCheckpointReturnReview;
  "return.apply": CloudCheckpointReturnResult;
  continuous: CloudCheckpointStatusReport;
  latest: z.infer<typeof CloudCheckpointSyncReceiptSchema> | null;
  "return.sync": Extract<CloudCheckpointSessionResult, { action: "return.sync" }>["data"];
  "sync.status": CloudProjectSyncReport;
  "sync.control": CloudProjectSyncReport;
}

type CheckpointCode =
  | "CLOUD_CHECKPOINT_REQUEST_INVALID"
  | "CLOUD_CHECKPOINT_UNAVAILABLE"
  | "CLOUD_CHECKPOINT_SCOPE_CHANGED"
  | "CLOUD_CHECKPOINT_RESULT_UNKNOWN"
  | "CLOUD_CHECKPOINT_REVIEW_EXPIRED"
  | "CLOUD_CHECKPOINT_INVALID"
  | "CLOUD_CHECKPOINT_DENIED"
  | "CLOUD_CHECKPOINT_BLOCKED"
  | "CLOUD_CHECKPOINT_TAMPERED"
  | "CLOUD_CHECKPOINT_REVIEW_REQUIRED"
  | "CLOUD_CHECKPOINT_CONFLICT"
  | "CLOUD_CHECKPOINT_INCOMPLETE";
export class CloudCheckpointClientError extends Error {
  constructor(
    readonly code: CheckpointCode,
    readonly outcomeUnknown = code === "CLOUD_CHECKPOINT_RESULT_UNKNOWN",
  ) {
    super(code);
  }
}

export interface CloudCheckpointClient {
  readonly scope: { workspaceId: string; projectId: string; cloudComputerId: string };
  request<T extends CloudCheckpointHostRequest>(
    input: T,
  ): Promise<CloudCheckpointResponses[T["action"]]>;
}

function checkpointResponseSchema(action: Exclude<CloudCheckpointAction, "bind" | "return.sync">) {
  switch (action) {
    case "status":
    case "continuous":
      return CloudCheckpointStatusReportSchema;
    case "prepare":
      return CloudCheckpointReviewSchema;
    case "commit":
    case "download":
      return CloudCheckpointCommitSchema;
    case "upload":
      return CloudCheckpointSyncReceiptSchema;
    case "latest":
      return CloudCheckpointSyncReceiptSchema.nullable();
    case "sync.status":
    case "sync.control":
      return CloudProjectSyncReportSchema;
    case "return.prepare":
      return CloudCheckpointReturnReviewSchema;
    default:
      return CloudCheckpointReturnResultSchema;
  }
}

function checkpointRequestError(error: unknown, reading: boolean): CloudCheckpointClientError {
  if (error instanceof CloudCheckpointClientError) return error;
  const known =
    error instanceof Error
      ? (/\b(CLOUD_CHECKPOINT_(?:INVALID|DENIED|BLOCKED|TAMPERED|REVIEW_REQUIRED|CONFLICT|UNAVAILABLE|INCOMPLETE))\b/.exec(
          error.message,
        )?.[1] as CheckpointCode | undefined)
      : undefined;
  return new CloudCheckpointClientError(
    known ?? (reading ? "CLOUD_CHECKPOINT_UNAVAILABLE" : "CLOUD_CHECKPOINT_RESULT_UNKNOWN"),
    !reading,
  );
}

function parseBindResult(value: unknown, cloudComputerId: string) {
  const bound = CloudCheckpointSessionResultSchema.safeParse({ action: "bind", data: value });
  if (!bound.success || bound.data.action !== "bind")
    throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_UNAVAILABLE");
  if (bound.data.data.scope.cloudComputerId !== cloudComputerId)
    throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED");
  return bound.data.data;
}

/** A safe-return reply for other revisions is an unknown write, never a success. */
function parseReturnSyncResult(
  value: unknown,
  requested: { departureRevision: string; returnRevision: string },
) {
  const synced = CloudCheckpointSessionResultSchema.safeParse({
    action: "return.sync",
    data: value,
  });
  if (!synced.success || synced.data.action !== "return.sync")
    throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_RESULT_UNKNOWN");
  if (
    synced.data.data.departureRevision !== requested.departureRevision ||
    synced.data.data.returnRevision !== requested.returnRevision
  )
    throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED", true);
  return synced.data.data;
}

function matchesTransferScope(
  scope: CloudCheckpointScope,
  cloudComputerId: string,
  pinned: CloudCheckpointScope | null,
): boolean {
  if (scope.cloudComputerId !== cloudComputerId) return false;
  if (!pinned) return true;
  return (
    scope.workspaceId === pinned.workspaceId &&
    scope.projectId === pinned.projectId &&
    scope.principalId === pinned.principalId
  );
}

/** Source host session owns principal, project resolution, gateway and cloud authorization. */
export function createCloudCheckpointClient(options: {
  scope: CloudCheckpointClient["scope"];
  request(input: CloudCheckpointHostRequest): Promise<unknown>;
}): CloudCheckpointClient {
  let transferScope: CloudCheckpointScope | null = null;
  return {
    scope: Object.freeze({ ...options.scope }),
    async request<T extends CloudCheckpointHostRequest>(
      input: T,
    ): Promise<CloudCheckpointResponses[T["action"]]> {
      const parsed = CloudCheckpointHostRequestSchema.safeParse(input);
      if (!parsed.success) throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_REQUEST_INVALID");
      if (
        input.workspaceId !== options.scope.workspaceId ||
        input.cloudComputerId !== options.scope.cloudComputerId
      )
        throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED");
      const reading =
        input.action === "status" ||
        input.action === "latest" ||
        input.action === "sync.status" ||
        input.action === "prepare" ||
        input.action === "return.prepare";
      let value: unknown;
      try {
        value = await options.request(parsed.data);
      } catch (error) {
        throw checkpointRequestError(error, reading);
      }
      if (input.action === "bind") {
        const bound = parseBindResult(value, options.scope.cloudComputerId);
        transferScope = { ...bound.scope };
        return bound as CloudCheckpointResponses[T["action"]];
      }
      if (input.action === "return.sync")
        return parseReturnSyncResult(value, input.input) as CloudCheckpointResponses[T["action"]];
      const result = checkpointResponseSchema(input.action).safeParse(value);
      if (!result.success)
        throw new CloudCheckpointClientError(
          reading ? "CLOUD_CHECKPOINT_UNAVAILABLE" : "CLOUD_CHECKPOINT_RESULT_UNKNOWN",
        );
      if (
        result.data &&
        input.action === "download" &&
        "revision" in result.data &&
        result.data.revision !== input.input.revision
      )
        throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED", !reading);
      if (result.data && "manifest" in result.data) {
        const { scope } = result.data.manifest;
        // The source host maps local registry IDs to control-issued transfer IDs.
        // Its authenticated RPC envelope pins local workspace/target/action; the
        // first valid review additionally pins the stable transfer scope here.
        if (!matchesTransferScope(scope, options.scope.cloudComputerId, transferScope))
          throw new CloudCheckpointClientError("CLOUD_CHECKPOINT_SCOPE_CHANGED");
        transferScope = { ...scope };
      }
      return result.data as CloudCheckpointResponses[T["action"]];
    },
  };
}
