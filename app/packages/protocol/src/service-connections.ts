// Service connections and integration connections (Amble-owned RPC).
// Amble-owned protocol additions.
// messages.ts imports these and adds them to its unions.
import { z } from "zod";

export const IntegrationConnectionProviderSchema = z.enum([
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "notion",
  // COMPAT(expandedIntegrationProviders): added 2026-10-31. Host responses
  // include these only when the client's acceptedProviders list names them;
  // older clients keep receiving their compiled provider set.
  "gitlab",
  "jira",
  "asana",
  "trello",
  "airtable",
  "sentry",
  "figma",
]);
export type IntegrationConnectionProvider = z.infer<typeof IntegrationConnectionProviderSchema>;

export const IntegrationConnectionStatusSchema = z.object({
  provider: IntegrationConnectionProviderSchema,
  connected: z.boolean(),
});
export type IntegrationConnectionStatus = z.infer<typeof IntegrationConnectionStatusSchema>;

export const ServiceConnectionCategorySchema = z.enum([
  "email",
  "calendar",
  "files",
  "messaging",
  "projects",
]);
export type ServiceConnectionCategory = z.infer<typeof ServiceConnectionCategorySchema>;

export const ServiceConnectionAuthKindSchema = z.enum(["token", "oauth"]);
export type ServiceConnectionAuthKind = z.infer<typeof ServiceConnectionAuthKindSchema>;

export const ServiceConnectionStatusSchema = z.enum([
  "connected",
  "not_connected",
  "needs_reauth",
  "unavailable",
]);
export type ServiceConnectionStatus = z.infer<typeof ServiceConnectionStatusSchema>;

export const ServiceConnectionUnavailableReasonSchema = z.enum([
  "oauth_not_configured",
  "host_unsupported",
  "not_implemented",
]);
export type ServiceConnectionUnavailableReason = z.infer<
  typeof ServiceConnectionUnavailableReasonSchema
>;

export const ServiceConnectionSummarySchema = z.object({
  providerId: z.string().min(1).max(64),
  displayName: z.string().max(80),
  category: ServiceConnectionCategorySchema,
  authKind: ServiceConnectionAuthKindSchema,
  status: ServiceConnectionStatusSchema,
  // Public account identity only; never a credential.
  accountLabel: z.string().max(256).optional(),
  connectedAt: z.string().max(40).optional(),
  unavailableReason: ServiceConnectionUnavailableReasonSchema.optional(),
  // COMPAT(serviceConnectionContentReadable): added 2026-12-08. Whether this host has read tools
  // for the service. Older hosts omit it, so absent means unknown, not unreadable.
  contentReadable: z.boolean().optional(),
});
export type ServiceConnectionSummary = z.infer<typeof ServiceConnectionSummarySchema>;

/** One tool or read operation a connection gives agents, as the host defines it. */
export const ServiceConnectionAgentToolSchema = z.object({
  name: z.string().min(1).max(100),
  title: z.string().max(120).optional(),
  description: z.string().max(1000).optional(),
  /** `account` reads, `link` reads a shared link, `bot` is Bot-only and approved per use. */
  source: z.string().max(20),
});
export type ServiceConnectionAgentTool = z.infer<typeof ServiceConnectionAgentToolSchema>;

export const ServiceConnectionOAuthStartResultSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("started"),
    attemptId: z.string(),
    authorizationUrl: z.string(),
    expiresAt: z.string(),
  }),
  z.object({
    status: z.literal("error"),
    code: z.enum(["oauth_not_configured", "unknown_provider", "unsupported", "already_pending"]),
    message: z.string(),
  }),
]);
export type ServiceConnectionOAuthStartResult = z.infer<
  typeof ServiceConnectionOAuthStartResultSchema
>;

export const ServiceConnectionOAuthAttemptStatusSchema = z.enum([
  "pending",
  "connected",
  "denied",
  "expired",
  "failed",
]);
export type ServiceConnectionOAuthAttemptStatus = z.infer<
  typeof ServiceConnectionOAuthAttemptStatusSchema
>;

export const ConnectionsListRequestMessageSchema = z.object({
  type: z.literal("connections.list.request"),
  requestId: z.string(),
});

export const ConnectionsOAuthStartRequestMessageSchema = z.object({
  type: z.literal("connections.oauth.start.request"),
  requestId: z.string(),
  providerId: z.string().min(1).max(64),
});

export const ConnectionsOAuthStatusRequestMessageSchema = z.object({
  type: z.literal("connections.oauth.status.request"),
  requestId: z.string(),
  attemptId: z.string(),
});

export const ConnectionsOAuthDisconnectRequestMessageSchema = z.object({
  type: z.literal("connections.oauth.disconnect.request"),
  requestId: z.string(),
  providerId: z.string().min(1).max(64),
});

export const ConnectionsOAuthClientSaveRequestMessageSchema = z.object({
  type: z.literal("connections.oauth.client.save.request"),
  requestId: z.string(),
  providerId: z.string().min(1).max(64),
  clientId: z.string().min(1).max(512),
  clientSecret: z.string().min(1).max(4096).optional(),
});

export const ConnectionsAccessTokenSaveRequestMessageSchema = z.object({
  type: z.literal("connections.oauth.token.save.request"),
  requestId: z.string(),
  providerId: z.string().min(1).max(64),
  accessToken: z.string().min(1).max(16384),
});

export const ConnectionsAccessTokenSaveResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("saved"), connection: ServiceConnectionSummarySchema }),
  z.object({
    status: z.literal("error"),
    code: z.enum(["unknown_provider", "unsupported", "invalid_token", "storage_unavailable"]),
    message: z.string(),
  }),
]);
export type ConnectionsAccessTokenSaveResult = z.infer<
  typeof ConnectionsAccessTokenSaveResultSchema
>;

export const ServiceConnectionClientSaveResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("saved"), connection: ServiceConnectionSummarySchema }),
  z.object({
    status: z.literal("error"),
    code: z.enum(["unknown_provider", "unsupported", "invalid_client", "storage_unavailable"]),
    message: z.string(),
  }),
]);
export type ServiceConnectionClientSaveResult = z.infer<
  typeof ServiceConnectionClientSaveResultSchema
>;

export const IntegrationsConnectionListRequestMessageSchema = z.object({
  type: z.literal("integrations.connection.list.request"),
  requestId: z.string(),
  // COMPAT(additionalIntegrations): added in beta.77; retain until 2027-04-02
  // and the supported client floor understands Discord and Linear provider IDs.
  includeAdditionalProviders: z.boolean().optional(),
  // COMPAT(integrationProviderIntersection): added in beta.78. Unknown future IDs
  // are accepted here and filtered by the host; they are never echoed in its response.
  // Retain the legacy boolean/default lists until at least 2027-04-02 and a raised client floor.
  acceptedProviders: z.array(z.string().min(1).max(64)).max(32).optional(),
});

export const IntegrationsConnectionSaveRequestMessageSchema = z.object({
  type: z.literal("integrations.connection.save.request"),
  requestId: z.string(),
  provider: IntegrationConnectionProviderSchema,
  token: z.string().min(1).max(4096),
});

export const IntegrationsConnectionRemoveRequestMessageSchema = z.object({
  type: z.literal("integrations.connection.remove.request"),
  requestId: z.string(),
  provider: IntegrationConnectionProviderSchema,
});

export const IntegrationsConnectionListResponseMessageSchema = z.object({
  type: z.literal("integrations.connection.list.response"),
  payload: z
    .object({ requestId: z.string(), connections: z.array(IntegrationConnectionStatusSchema) })
    .passthrough(),
});

export const IntegrationsConnectionSaveResponseMessageSchema = z.object({
  type: z.literal("integrations.connection.save.response"),
  payload: z
    .object({ requestId: z.string(), connection: IntegrationConnectionStatusSchema })
    .passthrough(),
});

export const IntegrationsConnectionRemoveResponseMessageSchema = z.object({
  type: z.literal("integrations.connection.remove.response"),
  payload: z
    .object({ requestId: z.string(), connection: IntegrationConnectionStatusSchema })
    .passthrough(),
});

export const ConnectionsListResponseMessageSchema = z.object({
  type: z.literal("connections.list.response"),
  payload: z
    .object({
      requestId: z.string(),
      connections: z.array(ServiceConnectionSummarySchema),
      // COMPAT(serviceConnectionAgentTools): added 2026-12-25, keyed by providerId. Older hosts
      // omit it and clients then list no tools for account connections.
      agentTools: z.record(z.string(), z.array(ServiceConnectionAgentToolSchema)).optional(),
    })
    .passthrough(),
});

export const ConnectionsOAuthStartResponseMessageSchema = z.object({
  type: z.literal("connections.oauth.start.response"),
  payload: z
    .object({ requestId: z.string(), result: ServiceConnectionOAuthStartResultSchema })
    .passthrough(),
});

export const ConnectionsOAuthStatusResponseMessageSchema = z.object({
  type: z.literal("connections.oauth.status.response"),
  payload: z
    .object({
      requestId: z.string(),
      attemptStatus: ServiceConnectionOAuthAttemptStatusSchema,
      connection: ServiceConnectionSummarySchema.optional(),
    })
    .passthrough(),
});

export const ConnectionsOAuthDisconnectResponseMessageSchema = z.object({
  type: z.literal("connections.oauth.disconnect.response"),
  payload: z
    .object({ requestId: z.string(), connection: ServiceConnectionSummarySchema })
    .passthrough(),
});

export const ConnectionsOAuthClientSaveResponseMessageSchema = z.object({
  type: z.literal("connections.oauth.client.save.response"),
  payload: z
    .object({ requestId: z.string(), result: ServiceConnectionClientSaveResultSchema })
    .passthrough(),
});

export const ConnectionsAccessTokenSaveResponseMessageSchema = z.object({
  type: z.literal("connections.oauth.token.save.response"),
  payload: z
    .object({ requestId: z.string(), result: ConnectionsAccessTokenSaveResultSchema })
    .passthrough(),
});
