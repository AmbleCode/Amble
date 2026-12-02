import { z } from "zod";

export const IntegrationContextDocumentSchema = z.object({
  provider: z.enum(["slack", "microsoft-teams", "discord", "linear", "github", "notion"]),
  url: z.string().max(4096),
  title: z.string().max(4096),
  markdown: z.string().max(40_000),
  messageCount: z.number().int().min(0).max(50),
  truncated: z.boolean(),
  readAt: z.string().datetime(),
});

export const IntegrationContextReadResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("resolved"), document: IntegrationContextDocumentSchema }),
  z.object({
    status: z.literal("unavailable"),
    code: z.enum([
      "unsupported_link",
      "not_connected",
      "invalid_credentials",
      "unauthorized",
      "forbidden",
      "not_in_channel",
      "not_found",
      "rate_limited",
      "unreachable",
      "invalid_response",
    ]),
    message: z.string().max(1024),
  }),
]);

export type IntegrationContextReadResult = z.infer<typeof IntegrationContextReadResultSchema>;
export type IntegrationContextDocument = z.infer<typeof IntegrationContextDocumentSchema>;

export const IntegrationContextReadRequestSchema = z.object({
  type: z.literal("integrations.context.read.request"),
  requestId: z.string(),
  url: z.string().trim().min(1).max(4096),
});
export const IntegrationContextReadResponseSchema = z.object({
  type: z.literal("integrations.context.read.response"),
  payload: z.object({ requestId: z.string(), result: IntegrationContextReadResultSchema }),
});
