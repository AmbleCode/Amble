import { z } from "zod";
import { SDK_INITIALIZE_TOOLS_LIST_PROVENANCE } from "./lyre-wire-names.js";

// Optional capability; integration owner allocates the additive protocol revision.
export const ToolDiagnosticCodeSchema = z.enum([
  "TOOL_DIAGNOSTICS_DENIED",
  "TOOL_DIAGNOSTICS_CHANGED",
  "TOOL_DIAGNOSTICS_UNSUPPORTED",
  "TOOL_DIAGNOSTICS_AUTHENTICATION",
  "TOOL_DIAGNOSTICS_TRANSPORT",
  "TOOL_DIAGNOSTICS_LIMIT",
  "TOOL_DIAGNOSTICS_UNKNOWN",
  "TOOL_DIAGNOSTICS_UNREVIEWED",
  "TOOL_DIAGNOSTICS_NOT_FOUND",
]);
export const ToolLaunchSchema = z.object({
  agentId: z.string().max(200),
  provider: z.string().max(100),
  // Optional host-captured native adapter; provider remains the selected account ID.
  nativeMcpAdapter: z.literal("codex").optional(),
  status: z.enum(["matches", "different", "missing", "unsupported", "unknown", "unavailable"]),
  authentication: z.literal("not-established-by-sdk-probe"),
  discovery: z.literal("native-discovery-not-reported"),
});
export const ToolDiagnosticReviewSchema = z.object({
  serverName: z.string().min(1).max(100),
  revision: z.string().max(100),
  transport: z.enum(["http", "sse", "stdio"]),
  provenance: z.literal("saved-host-registry"),
  launch: ToolLaunchSchema.optional(),
});
export const ToolDiagnosticReportSchema = z.object({
  serverName: z.string().min(1).max(100),
  revision: z.string().max(100),
  observedAt: z.string().datetime(),
  probeId: z.string().max(100).optional(),
  provenance: z.enum(SDK_INITIALIZE_TOOLS_LIST_PROVENANCE),
  status: z.enum([
    "reachable",
    "authentication-failed",
    "transport-failed",
    "unsupported",
    "unknown",
    "limited",
  ]),
  code: ToolDiagnosticCodeSchema.optional(),
  tools: z.array(z.object({ name: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/) })).max(128),
  toolCount: z.number().int().min(0).max(128),
  partial: z.boolean(),
});
export const ToolDiagnosticSchemaDocumentSchema = z.object({
  serverName: z.string().min(1).max(100),
  probeId: z.string().max(100),
  revision: z.string().max(100),
  toolName: z.string().max(100),
  schemaJson: z.string().max(32768),
  provenance: z.literal("selected-tools-list-schema"),
});
const Request = z.object({
  requestId: z.string().min(1).max(200),
  operationId: z.string().min(1).max(200),
});
const Selected = Request.extend({ serverName: z.string().min(1).max(100) });
export const ToolDiagnosticsReviewRequestSchema = Selected.extend({
  type: z.literal("tool.diagnostics.review.request"),
  agentId: z.string().min(1).max(200).optional(),
});
export const ToolDiagnosticsProbeRequestSchema = Selected.extend({
  type: z.literal("tool.diagnostics.probe.request"),
  revision: z.string().min(1).max(100),
  reviewed: z.literal(true),
});
export const ToolDiagnosticsSchemaRequestSchema = Selected.extend({
  type: z.literal("tool.diagnostics.schema.request"),
  probeId: z.string().min(1).max(100),
  revision: z.string().min(1).max(100),
  toolName: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/),
});
export const ToolDiagnosticsCancelRequestSchema = Request.extend({
  type: z.literal("tool.diagnostics.cancel.request"),
});
export const ToolDiagnosticsReviewResponseSchema = z.object({
  type: z.literal("tool.diagnostics.review.response"),
  payload: z.object({ requestId: z.string(), review: ToolDiagnosticReviewSchema }),
});
export const ToolDiagnosticsProbeResponseSchema = z.object({
  type: z.literal("tool.diagnostics.probe.response"),
  payload: z.object({ requestId: z.string(), report: ToolDiagnosticReportSchema }),
});
export const ToolDiagnosticsSchemaResponseSchema = z.object({
  type: z.literal("tool.diagnostics.schema.response"),
  payload: z.object({ requestId: z.string(), document: ToolDiagnosticSchemaDocumentSchema }),
});
export const ToolDiagnosticsCancelResponseSchema = z.object({
  type: z.literal("tool.diagnostics.cancel.response"),
  payload: z.object({ requestId: z.string() }),
});
export const ToolDiagnosticsInvalidatedSchema = z.object({
  type: z.literal("tool.diagnostics.invalidated"),
  // The host tags a subscribed event with its subscription; dropping it here hides the event from observers.
  payload: z.object({ reason: z.literal("scope-changed"), subscriptionId: z.string().optional() }),
});
export const NativeMcpStateSchema = z.object({
  status: z.enum([
    "connected",
    "pending",
    "failed",
    "needs-auth",
    "disabled",
    "missing",
    "unknown",
    "unavailable",
  ]),
  authentication: z.enum(["authenticated", "required", "unknown", "unsupported"]),
  reconnect: z.boolean(),
});
export const NativeMcpReportSchema = NativeMcpStateSchema.extend({
  agentId: z.string().min(1).max(200),
  serverName: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/),
  provider: z.string().max(100),
  observedAt: z.string().datetime(),
  provenance: z.literal("native-conversation-mcp"),
  reason: z
    .enum([
      "active-session-required",
      "configuration-changed",
      "provider-unsupported",
      "native-api-unsupported",
      "sign-in-required",
      "selected-server-missing",
      "status-unknown",
      "recovery-unsupported",
    ])
    .optional(),
  token: z.string().max(100).optional(),
});
export const ToolDiagnosticsNativeRequestSchema = Selected.extend({
  type: z.literal("tool.diagnostics.native.request"),
  agentId: z.string().min(1).max(200),
  action: z.enum(["status", "reconnect"]),
  token: z.string().max(100).optional(),
});
export const ToolDiagnosticsNativeResponseSchema = z.object({
  type: z.literal("tool.diagnostics.native.response"),
  payload: z.object({ requestId: z.string(), report: NativeMcpReportSchema }),
});
export type NativeMcpState = z.infer<typeof NativeMcpStateSchema>;
export type NativeMcpReport = z.infer<typeof NativeMcpReportSchema>;
export type ToolDiagnosticReview = z.infer<typeof ToolDiagnosticReviewSchema>;
export type ToolDiagnosticReport = z.infer<typeof ToolDiagnosticReportSchema>;
export type ToolDiagnosticSchemaDocument = z.infer<typeof ToolDiagnosticSchemaDocumentSchema>;
export type ToolDiagnosticCode = z.infer<typeof ToolDiagnosticCodeSchema>;
