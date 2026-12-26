import { z } from "zod";

/** COMPAT(mcpAppsReadOnly): additive beta.125; gate new reads on the optional host capability. */
export const McpAppDeclarationSchema = z.object({
  toolName: z.string().min(1).max(256),
  resourceUri: z
    .string()
    .max(2048)
    .regex(/^ui:\/\/[^\s]+$/),
});
export const McpAppDocumentSchema = McpAppDeclarationSchema.extend({
  serverName: z.string().min(1).max(100),
  html: z.string().max(256 * 1024),
  mimeType: z.literal("text/html;profile=mcp-app"),
  provenance: z.literal("tools/list → resources/read"),
});
export const McpAppsErrorCodeSchema = z.enum([
  "MCP_APPS_DENIED",
  "MCP_APPS_UNSUPPORTED",
  "MCP_APPS_LIMIT",
  "MCP_APPS_UNDECLARED",
  "MCP_APPS_RESOURCE",
  "MCP_APPS_CONNECTION",
]);
const Request = z.object({
  requestId: z.string().min(1).max(200),
  operationId: z.string().min(1).max(200),
});
const SelectedServer = Request.extend({ serverName: z.string().min(1).max(100) });
export const McpAppsListRequestSchema = SelectedServer.extend({
  type: z.literal("mcp.apps.list.request"),
});
export const McpAppsReadRequestSchema = SelectedServer.extend({
  type: z.literal("mcp.apps.read.request"),
  toolName: z.string().min(1).max(256),
  resourceUri: z
    .string()
    .max(2048)
    .regex(/^ui:\/\/[^\s]+$/),
});
export const McpAppsCancelRequestSchema = Request.extend({
  type: z.literal("mcp.apps.cancel.request"),
});
export const McpAppsListResponseSchema = z.object({
  type: z.literal("mcp.apps.list.response"),
  payload: z.object({
    requestId: z.string(),
    declarations: z.array(McpAppDeclarationSchema).max(128),
  }),
});
export const McpAppsReadResponseSchema = z.object({
  type: z.literal("mcp.apps.read.response"),
  payload: z.object({ requestId: z.string(), document: McpAppDocumentSchema }),
});
export const McpAppsCancelResponseSchema = z.object({
  type: z.literal("mcp.apps.cancel.response"),
  payload: z.object({ requestId: z.string() }),
});
export const McpAppsInvalidatedSchema = z.object({
  type: z.literal("mcp.apps.invalidated"),
  // The host tags a subscribed event with its subscription; dropping it here hides the event from observers.
  payload: z.object({ reason: z.literal("scope-changed"), subscriptionId: z.string().optional() }),
});
export type McpAppDeclaration = z.infer<typeof McpAppDeclarationSchema>;
export type McpAppDocument = z.infer<typeof McpAppDocumentSchema>;
export type McpAppsErrorCode = z.infer<typeof McpAppsErrorCodeSchema>;
