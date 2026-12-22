import { z } from "zod";
import { isAmbleMcpServerName } from "./tool-name-normalization.js";

const id = z.string().min(1).max(120);
const revision = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const serverName = z
  .string()
  .regex(/^[A-Za-z0-9_.-]{1,100}$/)
  .refine((name) => !isAmbleMcpServerName(name));
const toolName = z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/);
export const BotConnectionTargetSchema = z.strictObject({
  agentId: id,
  dotId: id,
  workspaceId: z.string().min(1).max(4096),
});
export const BotConnectionEnrollmentSchema = BotConnectionTargetSchema.extend({
  pageBindingRevision: revision,
  connectedApps: z.boolean(),
});
export const BotConnectionBindingSchema = BotConnectionTargetSchema.extend({
  pageBindingRevision: revision,
  revision,
  managed: z.literal(true),
});
export const BotConnectionToolSchema = z.strictObject({
  name: toolName,
  title: z.string().max(160),
  description: z.string().max(1000),
  readOnlyHint: z.boolean(),
  enabled: z.boolean(),
  requiresApproval: z.boolean(),
});
export const BotConnectionResourceSchema = z.strictObject({
  uri: z.string().min(1).max(2048),
  name: z.string().max(160),
  mimeType: z.string().max(160).optional(),
  enabled: z.boolean(),
});
/** Actual mediated support. Native provider support is a separate launch-policy owner. */
export const BotConnectionCapabilitiesSchema = z.strictObject({
  status: z.enum(["supported", "unsupported"]),
  auth: z.enum(["registered-headers", "unqualified"]),
  tools: z.boolean(),
  resources: z.boolean(),
  structuredContent: z.boolean(),
  resourceTemplates: z.literal(false),
  subscriptions: z.literal(false),
  oauth: z.literal(false),
  scope: z.literal("exact-operation"),
  code: z.string().max(100).nullable(),
});
export const BotConnectionMonitorOperationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("tool"),
    name: toolName,
    arguments: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({ kind: z.literal("resource"), uri: z.string().min(1).max(2048) }),
]);
/** Host-sealed ceiling, persisted by the responsibility owner; never trust a model-supplied grant. */
export const BotConnectionMonitorSourceSchema = z.strictObject({
  target: BotConnectionTargetSchema,
  serverName,
  pageBindingRevision: revision,
  bindingRevision: revision,
  globalRevision: revision,
  specialistRevision: revision,
  catalogRevision: revision,
  configRevision: digest,
  operation: BotConnectionMonitorOperationSchema,
  scope: z.literal("exact-operation"),
  expiresAt: revision,
  seal: digest,
});
export const BotConnectionMonitorEffectSchema = z.strictObject({
  responsibilityId: id,
  revision,
  wakeId: id,
  sequence: revision,
  sourceSeal: digest,
});
export const BotConnectionContentResultSchema = z.strictObject({
  text: z.string().max(16000),
  isError: z.boolean(),
  truncated: z.boolean(),
  incomplete: z.boolean().optional(),
  contentKinds: z.array(z.string().max(80)).max(16).optional(),
});
export const BotConnectionCatalogSchema = z.strictObject({
  serverName,
  revision,
  configRevision: digest,
  enabled: z.boolean(),
  partial: z.boolean(),
  observedAt: revision,
  tools: z.array(BotConnectionToolSchema).max(128),
  resources: z.array(BotConnectionResourceSchema).max(128).optional(),
});
export const BotConnectionActionStatusSchema = z.enum([
  "pending",
  "ready",
  "running",
  "result",
  "declined",
  "expired",
  "unknown",
]);
/**
 * COMPAT(botApprovalAnswers, ADR-0171): optional on the wire. A host sends these only to a client that
 * advertised `bot_approval_answers`, and accepts `answer` only from one. `other` means not recognized,
 * never safe.
 */
export const BotConnectionActionKindSchema = z.enum([
  "pay",
  "delete",
  "send",
  "share",
  "post",
  "credential_change",
  "other",
]);
export const BotConnectionAnswerSchema = z.enum(["once", "conversation", "always"]);
export type BotConnectionAnswer = z.infer<typeof BotConnectionAnswerSchema>;
export const BotConnectionActionSummarySchema = z.strictObject({
  id,
  sequence: revision,
  digest,
  serverName,
  toolName,
  status: BotConnectionActionStatusSchema,
  createdAt: revision,
  expiresAt: revision,
});
export const BotConnectionActionSchema = BotConnectionActionSummarySchema.extend({
  target: BotConnectionTargetSchema,
  requestedBy: z.string().min(1).max(240),
  pageBindingRevision: revision,
  bindingRevision: revision,
  globalRevision: revision,
  specialistRevision: revision,
  catalogRevision: revision,
  configRevision: digest,
  requiresApproval: z.boolean(),
  /** Host-derived from the tool name; never stored. */
  kind: BotConnectionActionKindSchema.optional(),
  /** The answers a held action may be given, enforced by the host. Present only while it is pending. */
  answers: z.array(BotConnectionAnswerSchema).max(3).optional(),
  /**
   * COMPAT(botAutoReview, ADR-0338): host state on a held action that smart auto-review denied. The
   * Owner may still allow it once or decline; no standing answer is offered. Stored with the action,
   * never sent to a client, and optional so older stored rows still parse.
   */
  reviewerDenied: z
    .strictObject({
      reason: z.string().max(500),
      decisionId: z.string().max(64).nullable(),
    })
    .optional(),
  /** Set when a standing answer let this action through without asking. */
  standing: z.enum(["conversation", "always"]).optional(),
  inputSchema: z.string().max(32768),
  arguments: z.record(z.string(), z.unknown()),
  resourceUri: z.string().min(1).max(2048).optional(),
  monitorEffect: BotConnectionMonitorEffectSchema.optional(),
  decidedBy: z.string().min(1).max(240).nullable(),
  result: BotConnectionContentResultSchema.nullable(),
  code: z.string().max(100).nullable(),
});
/**
 * COMPAT(botApprovalAnswers, ADR-0173): the Owner's standing answers for one Bot, optional on the wire.
 * Sent only to an Owner session whose client advertised `bot_approval_answers_v1`; absent means the host
 * does not keep them or the client may not see them. `unavailable` means the saved list could not be read,
 * which is never shown as an empty list.
 */
export const BotConnectionStandingEntrySchema = z.strictObject({
  id,
  scope: z.enum(["conversation", "always"]),
  serverName,
  toolName,
  kind: z.enum(["delete", "send", "post"]),
  createdAt: revision,
  lastUsedAt: revision.optional(),
  /** Run-audit id of the last run that used it (the audit panel shows the same short reference). */
  runId: z.string().min(1).max(120).optional(),
});
export const BotConnectionStandingSchema = z.strictObject({
  entries: z.array(BotConnectionStandingEntrySchema).max(192),
  unavailable: z.boolean().optional(),
});
export const BotConnectionSnapshotSchema = z.strictObject({
  target: BotConnectionTargetSchema,
  binding: BotConnectionBindingSchema.nullable(),
  currentPageBindingRevision: revision,
  nativeMcpSuppressed: z.boolean(),
  global: z.strictObject({ enabled: z.boolean(), revision }),
  specialist: z.strictObject({ enabled: z.boolean(), revision }),
  servers: z
    .array(
      z.strictObject({
        name: serverName,
        transport: z.enum(["http", "sse", "stdio"]),
        supported: z.boolean(),
        configRevision: digest,
        enabled: z.boolean(),
        catalogRevision: revision,
        toolCount: revision,
        resourceCount: revision.optional(),
        capabilities: BotConnectionCapabilitiesSchema.optional(),
        stale: z.boolean(),
      }),
    )
    .max(128),
  actions: z.array(BotConnectionActionSummarySchema).max(128),
  retiredThrough: revision,
  standing: BotConnectionStandingSchema.optional(),
});
const target = { target: BotConnectionTargetSchema };
export const BotConnectionsRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("snapshot"), ...target }),
  z.strictObject({
    action: z.literal("set_global"),
    ...target,
    expectedRevision: revision,
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("set_specialist"),
    ...target,
    expectedRevision: revision,
    enabled: z.boolean(),
  }),
  z.strictObject({ action: z.literal("remove_binding"), ...target, expectedRevision: revision }),
  z.strictObject({ action: z.literal("rebind_agent"), ...target, expectedRevision: revision }),
  z.strictObject({ action: z.literal("read_catalog"), ...target, serverName }),
  z.strictObject({
    action: z.literal("capture_monitor_source"),
    ...target,
    serverName,
    operation: BotConnectionMonitorOperationSchema,
    expectedCatalogRevision: revision,
    expectedConfigRevision: digest,
    expiresAt: revision,
  }),
  z.strictObject({
    action: z.literal("refresh_catalog"),
    ...target,
    serverName,
    expectedRevision: revision,
  }),
  z.strictObject({
    action: z.literal("set_server"),
    ...target,
    serverName,
    expectedRevision: revision,
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("set_tool"),
    ...target,
    serverName,
    toolName,
    expectedRevision: revision,
    enabled: z.boolean(),
    requiresApproval: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("set_resource"),
    ...target,
    serverName,
    uri: z.string().min(1).max(2048),
    expectedRevision: revision,
    enabled: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("prepare_resource"),
    ...target,
    serverName,
    uri: z.string().min(1).max(2048),
    expectedCatalogRevision: revision,
    expectedConfigRevision: digest,
    effectSequence: revision.optional(),
  }),
  z.strictObject({ action: z.literal("describe_tool"), ...target, serverName, toolName }),
  z.strictObject({
    action: z.literal("prepare_action"),
    ...target,
    serverName,
    toolName,
    expectedCatalogRevision: revision,
    expectedConfigRevision: digest,
    arguments: z.record(z.string(), z.unknown()),
    effectSequence: revision.optional(),
  }),
  z.strictObject({ action: z.literal("read_action"), ...target, actionId: id }),
  z.strictObject({ action: z.literal("list_history"), ...target }),
  z.strictObject({ action: z.literal("recover_binding"), ...target }),
  z.strictObject({
    action: z.literal("cleanup_binding"),
    ...target,
    expectedRevision: revision,
    expectedPageBindingRevision: revision,
  }),
  z.strictObject({
    action: z.literal("run_action"),
    ...target,
    actionId: id,
    expectedDigest: digest,
  }),
  z.strictObject({
    action: z.literal("decide_action"),
    ...target,
    actionId: id,
    expectedDigest: digest,
    decision: z.enum(["approve", "decline"]),
    /** With `approve` only. Standing answers are refused for any kind but delete, send and post. */
    answer: BotConnectionAnswerSchema.optional(),
  }),
  z.strictObject({ action: z.literal("retire_actions"), ...target, throughSequence: revision }),
  // COMPAT(botApprovalAnswers, ADR-0173): turn one standing answer off. Owner only; answers with a snapshot.
  z.strictObject({ action: z.literal("revoke_standing"), ...target, standingId: id }),
]);
export const BotConnectionsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("monitor-source"), source: BotConnectionMonitorSourceSchema }),
  z.strictObject({ type: z.literal("snapshot"), snapshot: BotConnectionSnapshotSchema }),
  z.strictObject({ type: z.literal("catalog"), catalog: BotConnectionCatalogSchema }),
  z.strictObject({
    type: z.literal("tool"),
    tool: BotConnectionToolSchema,
    catalogRevision: revision,
    configRevision: digest,
    inputSchema: z.string().max(32768),
  }),
  z.strictObject({ type: z.literal("action"), action: BotConnectionActionSchema }),
  z.strictObject({
    type: z.literal("history"),
    actions: z.array(BotConnectionActionSummarySchema).max(256),
  }),
  z.strictObject({
    type: z.literal("binding-recovery"),
    target: BotConnectionTargetSchema,
    cleanup: z
      .strictObject({ bindingRevision: revision, pageBindingRevision: revision })
      .nullable(),
  }),
  z.strictObject({ type: z.literal("retired"), count: revision }),
  z.strictObject({ type: z.literal("unbound"), target: BotConnectionTargetSchema }),
]);
/**
 * COMPAT(botAccess, ADR-0360): the Owner's Bot connection settings for a whole computer, on the
 * existing connections request. Only a client that saw `server_info.features.botAccess` sends
 * these actions, so a previous-release peer never receives the added result.
 */
export const BotConnectionModeSchema = z.enum(["off", "ask", "allowed"]);
/**
 * COMPAT(botApprovalDefaults, ADR-0444): the kinds an Owner may set to ask every time. Paying, sharing
 * and sign-ins already always ask, so they are not listed. A setting only ever adds asking.
 */
export const BotAskKindSchema = z.enum(["delete", "send", "post", "other"]);
export type BotAskKind = z.infer<typeof BotAskKindSchema>;
export const BotAccessRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("access_read") }),
  // Both answer with `bot-ask-kinds`, sent only to a host with `server_info.features.botApprovalDefaults`.
  z.strictObject({ action: z.literal("access_read_kinds") }),
  z.strictObject({
    action: z.literal("access_set_kind"),
    kind: BotAskKindSchema,
    askEveryTime: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("access_set_host"),
    expectedRevision: digest,
    mode: BotConnectionModeSchema,
  }),
  z.strictObject({
    action: z.literal("access_set_host_server"),
    expectedRevision: digest,
    serverName,
    allowed: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("access_set_bot"),
    expectedRevision: digest,
    dotId: id,
    mode: BotConnectionModeSchema,
  }),
  z.strictObject({
    action: z.literal("access_set_bot_server"),
    expectedRevision: digest,
    dotId: id,
    serverName,
    enabled: z.boolean(),
  }),
]);
/**
 * The result is typed by name. Inferred, it pushes the session message union past what the compiler
 * can serialize (TS7056).
 */
export interface BotAccessSnapshot {
  /** Opaque; a change made against an older view is refused. */
  revision: string;
  host: { mode: BotConnectionMode };
  connections: {
    name: string;
    transport: "http" | "sse" | "stdio";
    supported: boolean;
    allowed: boolean;
  }[];
  bots: {
    dotId: string;
    /** The Bot's own setting. The computer's setting still applies on top of it. */
    mode: BotConnectionMode;
    /** Connections this Bot has set up, and whether each is on for it. */
    connections: { name: string; enabled: boolean }[];
  }[];
}
export interface BotAccessResult {
  type: "bot-access";
  access: BotAccessSnapshot;
}
export const BotAskKindsResultSchema = z.strictObject({
  type: z.literal("bot-ask-kinds"),
  askEveryTime: z.array(BotAskKindSchema).max(4),
});
export type BotAskKindsResult = z.infer<typeof BotAskKindsResultSchema>;
// Both type arguments: with only the output named, the input is `unknown` and the response payload
// that declares its input by name no longer accepts this schema.
export const BotAccessSnapshotSchema: z.ZodType<BotAccessSnapshot, BotAccessSnapshot> =
  z.strictObject({
    revision: digest,
    host: z.strictObject({ mode: BotConnectionModeSchema }),
    connections: z
      .array(
        z.strictObject({
          name: serverName,
          transport: z.enum(["http", "sse", "stdio"]),
          supported: z.boolean(),
          allowed: z.boolean(),
        }),
      )
      .max(128),
    bots: z
      .array(
        z.strictObject({
          dotId: id,
          mode: BotConnectionModeSchema,
          connections: z.array(z.strictObject({ name: serverName, enabled: z.boolean() })).max(64),
        }),
      )
      .max(128),
  });
export const BotAccessResultSchema: z.ZodType<BotAccessResult, BotAccessResult> = z.strictObject({
  type: z.literal("bot-access"),
  access: BotAccessSnapshotSchema,
});
export const isBotAccessRequest = (request: { action: string }): request is BotAccessRequest =>
  BotAccessRequestSchema.options.some((option) => option.shape.action.value === request.action);
export const BotConnectionsSessionRequestSchema = z.strictObject({
  type: z.literal("bot.connections.request"),
  requestId: z.string().min(1).max(200),
  request: z.union([BotConnectionsRequestSchema, BotAccessRequestSchema]),
});
/** Declared by name for the same compiler limit (TS7056, ADR-0399). The wire shape is unchanged. */
export interface BotConnectionsSessionResponsePayload {
  requestId: string;
  result: BotConnectionsResult | BotAccessResult | BotAskKindsResult | null;
  error: string | null;
}
const BotConnectionsSessionResponsePayloadSchema: z.ZodType<
  BotConnectionsSessionResponsePayload,
  BotConnectionsSessionResponsePayload
> = z.strictObject({
  requestId: z.string().min(1).max(200),
  result: z
    .union([BotConnectionsResultSchema, BotAccessResultSchema, BotAskKindsResultSchema])
    .nullable(),
  error: z.string().max(160).nullable(),
});
export interface BotConnectionsSessionResponseSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"bot.connections.response">;
    payload: z.ZodType<BotConnectionsSessionResponsePayload, BotConnectionsSessionResponsePayload>;
  },
  z.core.$strict
> {}
export const BotConnectionsSessionResponseSchema: BotConnectionsSessionResponseSchemaType =
  z.strictObject({
    type: z.literal("bot.connections.response"),
    payload: BotConnectionsSessionResponsePayloadSchema,
  });
export type BotConnectionTarget = z.infer<typeof BotConnectionTargetSchema>;
export type BotConnectionEnrollment = z.infer<typeof BotConnectionEnrollmentSchema>;
export type BotConnectionBinding = z.infer<typeof BotConnectionBindingSchema>;
export type BotConnectionTool = z.infer<typeof BotConnectionToolSchema>;
export type BotConnectionCatalog = z.infer<typeof BotConnectionCatalogSchema>;
export type BotConnectionAction = z.infer<typeof BotConnectionActionSchema>;
export type BotConnectionStandingEntry = z.infer<typeof BotConnectionStandingEntrySchema>;
export type BotConnectionSnapshot = z.infer<typeof BotConnectionSnapshotSchema>;
export type BotConnectionsRequest = z.infer<typeof BotConnectionsRequestSchema>;
export type BotConnectionsResult = z.infer<typeof BotConnectionsResultSchema>;
export type BotConnectionMonitorSource = z.infer<typeof BotConnectionMonitorSourceSchema>;
export type BotConnectionMonitorEffect = z.infer<typeof BotConnectionMonitorEffectSchema>;
export type BotConnectionMonitorOperation = z.infer<typeof BotConnectionMonitorOperationSchema>;
export type BotConnectionCapabilities = z.infer<typeof BotConnectionCapabilitiesSchema>;
export type BotConnectionContentResult = z.infer<typeof BotConnectionContentResultSchema>;
export type BotConnectionMode = z.infer<typeof BotConnectionModeSchema>;
export type BotAccessRequest = z.infer<typeof BotAccessRequestSchema>;
