// Agent provider continuation, unload, native review and rewind preview RPC (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";
import { AgentProviderSchema } from "./provider-manifest.js";
import { NativeReviewTargetSchema } from "./native-review.js";

export const AgentProviderContinueRequestMessageSchema = z.object({
  type: z.literal("agent.provider.continue.request"),
  agentId: z.string(),
  provider: AgentProviderSchema,
  /** Omitted: the target provider's default model. */
  model: z.string().optional(),
  requestId: z.string(),
});

export const AgentUnloadRequestMessageSchema = z.object({
  type: z.literal("agent.unload.request"),
  agentId: z.string(),
  requestId: z.string(),
});

// COMPAT(nativeReview): the feature was removed in 0.2.10. Both messages stay parseable; this
// host answers a request with a refusal.
export const NativeReviewRequestSchema = z.object({
  type: z.literal("agent.native_review.request"),
  requestId: z.string(),
  agentId: z.string().min(1),
  workspaceId: z.string().min(1),
  cwd: z.string().min(1),
  action: z.enum(["inspect", "start"]),
  token: z.string().max(128).optional(),
  target: NativeReviewTargetSchema.optional(),
});
export const NativeReviewResponseSchema = z.object({
  type: z.literal("agent.native_review.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    supported: z.boolean(),
    token: z.string().nullable(),
    turnId: z.string().nullable(),
    error: z.string().nullable(),
  }),
});

export const AgentRewindPreviewSchema = z.object({
  reviewToken: z.string().max(128),
  files: z
    .array(
      z.object({
        path: z.string().max(1024),
        current: z.string().max(131072),
        target: z.string().max(131072),
        revision: z.string().max(256),
      }),
    )
    .max(64),
  insertions: z.number().int().nonnegative().optional(),
  deletions: z.number().int().nonnegative().optional(),
});
export const AgentRewindPreviewRequestMessageSchema = z.object({
  type: z.literal("agent.rewind.preview.request"),
  agentId: z.string(),
  messageId: z.string(),
  mode: z.enum(["files", "both"]),
  requestId: z.string(),
});
export const AgentRewindPreviewResponseMessageSchema = z.object({
  type: z.literal("agent.rewind.preview.response"),
  payload: z.object({
    requestId: z.string(),
    agentId: z.string(),
    preview: AgentRewindPreviewSchema.nullable(),
    error: z.string().nullable(),
  }),
});
export type AgentRewindPreview = z.infer<typeof AgentRewindPreviewSchema>;
