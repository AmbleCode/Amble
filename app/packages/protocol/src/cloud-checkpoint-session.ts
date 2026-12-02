// Cloud checkpoint session RPC (Amble-owned).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";
import {
  CloudCheckpointHostRequestSchema,
  CloudCheckpointScopeSchema,
  CloudCheckpointCommitSchema,
  CloudCheckpointReviewSchema,
  CloudCheckpointStatusReportSchema,
  CloudCheckpointSyncReceiptSchema,
  CloudCheckpointReturnReviewSchema,
  CloudCheckpointReturnResultSchema,
  CloudProjectSyncReportSchema,
} from "./cloud-workspace-checkpoints.js";

export const CloudCheckpointSessionRequestSchema = z.strictObject({
  type: z.literal("cloud.checkpoint.request"),
  requestId: z.string().min(1).max(160),
  request: CloudCheckpointHostRequestSchema,
});
export const CloudCheckpointSessionResultSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("bind"),
    data: z.strictObject({
      scope: CloudCheckpointScopeSchema,
      status: CloudCheckpointStatusReportSchema,
    }),
  }),
  z.strictObject({ action: z.literal("status"), data: CloudCheckpointStatusReportSchema }),
  z.strictObject({
    action: z.literal("latest"),
    data: CloudCheckpointSyncReceiptSchema.nullable(),
  }),
  z.strictObject({
    action: z.literal("return.sync"),
    data: z.strictObject({
      departureRevision: z.string().regex(/^[a-f0-9]{64}$/),
      returnRevision: z.string().regex(/^[a-f0-9]{64}$/),
      result: CloudCheckpointReturnResultSchema,
    }),
  }),
  // COMPAT(cloudProjectSync): added 2026-11-07; retain through 2027-11-07.
  z.strictObject({ action: z.literal("sync.status"), data: CloudProjectSyncReportSchema }),
  z.strictObject({ action: z.literal("sync.control"), data: CloudProjectSyncReportSchema }),
  z.strictObject({ action: z.literal("prepare"), data: CloudCheckpointReviewSchema }),
  z.strictObject({ action: z.literal("commit"), data: CloudCheckpointCommitSchema }),
  z.strictObject({ action: z.literal("upload"), data: CloudCheckpointSyncReceiptSchema }),
  z.strictObject({ action: z.literal("download"), data: CloudCheckpointCommitSchema }),
  z.strictObject({ action: z.literal("return.prepare"), data: CloudCheckpointReturnReviewSchema }),
  z.strictObject({ action: z.literal("return.apply"), data: CloudCheckpointReturnResultSchema }),
  z.strictObject({ action: z.literal("continuous"), data: CloudCheckpointStatusReportSchema }),
]);
export const CloudCheckpointSessionResponseSchema = z.strictObject({
  type: z.literal("cloud.checkpoint.response"),
  payload: z.strictObject({
    requestId: z.string().min(1).max(160),
    workspaceId: z.string().min(1).max(160),
    cloudComputerId: z.string().min(1).max(160),
    result: CloudCheckpointSessionResultSchema,
  }),
});
export type CloudCheckpointSessionResult = z.infer<typeof CloudCheckpointSessionResultSchema>;
