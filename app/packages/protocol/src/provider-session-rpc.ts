// Provider setup, usage resolution and subagent model evidence RPC (Amble-owned).
// messages.ts imports these and adds them to its unions.
import { z } from "zod";
import { AgentProviderSchema } from "./provider-manifest.js";
import { ProviderSetupStateSchema } from "./provider-setup.js";

export const ProviderSetupRequestMessageSchema = z.object({
  type: z.literal("provider_setup_request"),
  provider: AgentProviderSchema,
  action: z.enum(["check", "login", "login-browser", "login-code", "submit-code", "cancel"]),
  authorizationCode: z
    .string()
    .regex(/^[A-Za-z0-9._~%+#=-]{1,2048}$/)
    .optional(),
  requestId: z.string(),
});
export const ProviderSetupResponseMessageSchema = z.object({
  type: z.literal("provider_setup_response"),
  payload: ProviderSetupStateSchema.extend({ requestId: z.string() }),
});

// COMPAT(agentResolveUsageReport): shipped in 0.9.7-beta.55, remove after 2027-04-30.
// Retained until then for clients from shipped releases; see ADR-0058.
export const AgentResolveUsageReportRequestMessageSchema = z.object({
  type: z.literal("agent.resolve_usage_report.request"),
  requestId: z.string(),
  agentId: z.string(),
});

// COMPAT(agentResolveUsageReport): shipped in 0.9.7-beta.55, remove after 2027-04-30.
// Superseded by the agentId-scoped usage.list_reports request; retained so a client
// from a shipped release keeps its composer usage pill. See ADR-0058.
export const AgentResolveUsageReportResponseMessageSchema = z.object({
  type: z.literal("agent.resolve_usage_report.response"),
  payload: z.object({ requestId: z.string(), reportId: z.string().nullable() }),
});

/** Native execution evidence for this descriptor's child, never a requested/configured model. */
const ProviderSubagentReportedModelIdentifierSchema = z
  .string()
  .min(1)
  .max(256)
  .refine(
    (value) =>
      value.trim() === value &&
      Array.from(value).every(
        (character) => character.charCodeAt(0) > 31 && character.charCodeAt(0) !== 127,
      ),
  );

export const ProviderSubagentReportedModelPayloadSchema = z.object({
  modelId: ProviderSubagentReportedModelIdentifierSchema,
  turnId: ProviderSubagentReportedModelIdentifierSchema,
});
export type ProviderSubagentReportedModelPayload = z.infer<
  typeof ProviderSubagentReportedModelPayloadSchema
>;
