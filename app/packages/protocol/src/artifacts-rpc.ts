// Agent artifacts RPC pair (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";
import { ArtifactsActionSchema, ArtifactsResultSchema } from "./artifacts.js";

// Dotted RPC pair for agent artifacts. Gated by features.artifacts.
export const ArtifactsRequestMessageSchema = z
  .object({
    type: z.literal("artifacts.request"),
    requestId: z.string().min(1).max(200),
    action: ArtifactsActionSchema,
  })
  .strict();

export const ArtifactsResponseMessageSchema = z
  .object({
    type: z.literal("artifacts.response"),
    payload: z
      .object({
        requestId: z.string().min(1).max(200),
        result: ArtifactsResultSchema,
      })
      .strict(),
  })
  .strict();

export type ArtifactsRequestMessage = z.infer<typeof ArtifactsRequestMessageSchema>;
export type ArtifactsResponseMessage = z.infer<typeof ArtifactsResponseMessageSchema>;
