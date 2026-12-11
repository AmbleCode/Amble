// Owner-only API keys agents use without seeing (ADR-0425). Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions. The access token is only ever a request
// field; no response carries it or a key value.
import { z } from "zod";

export const ApiKeyDefinitionMessageSchema = z.object({
  name: z.string().max(64),
  secretId: z.string().max(64),
  origin: z.string().max(256),
  auth: z.union([
    z.object({ type: z.literal("bearer") }),
    z.object({ type: z.literal("header"), header: z.string().max(64) }),
  ]),
  readable: z.boolean(),
});

export const ApiKeysManageRequestMessageSchema = z.object({
  type: z.literal("api_keys.manage.request"),
  requestId: z.string(),
  action: z.enum(["status", "connect", "list_secrets", "save", "remove"]),
  token: z.string().max(4096).optional(),
  serverUrl: z.string().max(256).optional(),
  key: ApiKeyDefinitionMessageSchema.optional(),
  name: z.string().max(64).optional(),
});

export const ApiKeysManageResponseMessageSchema = z.object({
  type: z.literal("api_keys.manage.response"),
  payload: z.object({
    requestId: z.string(),
    connected: z.boolean(),
    serverUrl: z.string().optional(),
    keys: z.array(ApiKeyDefinitionMessageSchema),
    secrets: z.array(z.object({ id: z.string(), name: z.string() })).optional(),
    error: z.object({ code: z.string(), message: z.string() }).optional(),
  }),
});
