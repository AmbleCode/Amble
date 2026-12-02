import { z } from "zod";

/**
 * Model surface of a user-owned, OpenAI-compatible AI gateway (for example a
 * self-hosted LiteLLM or a similar gateway). Amble probes the gateway to learn what it can route to;
 * it does not mirror the gateway's catalog or trust it as an upstream account.
 */
export const AiGatewayModelSchema = z.object({
  id: z.string().min(1).max(500),
  ownedBy: z.string().max(200).optional(),
});

export type AiGatewayModel = z.infer<typeof AiGatewayModelSchema>;

/** Ask the host to probe an OpenAI-compatible gateway's model list. */
export const AiGatewayProbeRequestSchema = z.object({
  type: z.literal("aigateway.probe.request"),
  baseUrl: z.string().min(1).max(2000),
  apiKey: z.string().max(2000).optional(),
  requestId: z.string(),
});

/**
 * `reachable` means the gateway answered its model list; `unauthorized` means it
 * answered but rejected the credential; `unreachable` covers everything that did
 * not answer (down, wrong address, timeout, non-gateway content).
 * `models` may be empty on a gateway with no connected providers.
 */
export const AiGatewayProbeResponseSchema = z.object({
  type: z.literal("aigateway.probe.response"),
  payload: z.object({
    status: z.enum(["reachable", "unauthorized", "unreachable"]),
    resolvedBaseUrl: z.string().max(2000),
    models: z.array(AiGatewayModelSchema).max(2000),
    modelsTruncated: z.boolean(),
    error: z.string().max(2000).nullable(),
    requestId: z.string(),
  }),
});

export type AiGatewayProbeRequest = z.infer<typeof AiGatewayProbeRequestSchema>;
export type AiGatewayProbeResponse = z.infer<typeof AiGatewayProbeResponseSchema>;
