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
export const SongConnectionTargetSchema = z.strictObject({
  agentId: id,
  dotId: id,
  workspaceId: z.string().min(1).max(4096),
});
export const SongConnectionEnrollmentSchema = SongConnectionTargetSchema.extend({
  pageBindingRevision: revision,
  connectedApps: z.boolean(),
});
export const SongConnectionBindingSchema = SongConnectionTargetSchema.extend({
  pageBindingRevision: revision,
  revision,
  managed: z.literal(true),
});
export const SongConnectionToolSchema = z.strictObject({
  name: toolName,
  title: z.string().max(160),
  description: z.string().max(1000),
  readOnlyHint: z.boolean(),
  enabled: z.boolean(),
  requiresApproval: z.boolean(),
});
export const SongConnectionResourceSchema = z.strictObject({
  uri: z.string().min(1).max(2048),
  name: z.string().max(160),
  mimeType: z.string().max(160).optional(),
  enabled: z.boolean(),
});
/** Actual mediated support. Native provider support is a separate launch-policy owner. */
export const SongConnectionCapabilitiesSchema = z.strictObject({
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
export const SongConnectionMonitorOperationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("tool"),
    name: toolName,
    arguments: z.record(z.string(), z.unknown()),
  }),
  z.strictObject({ kind: z.literal("resource"), uri: z.string().min(1).max(2048) }),
]);
/** Host-sealed ceiling, persisted by the responsibility owner; never trust a model-supplied grant. */
export const SongConnectionMonitorSourceSchema = z.strictObject({
  target: SongConnectionTargetSchema,
  serverName,
  pageBindingRevision: revision,
  bindingRevision: revision,
  globalRevision: revision,
  specialistRevision: revision,
  catalogRevision: revision,
  configRevision: digest,
  operation: SongConnectionMonitorOperationSchema,
  scope: z.literal("exact-operation"),
  expiresAt: revision,
  seal: digest,
});
export const SongConnectionMonitorEffectSchema = z.strictObject({
  responsibilityId: id,
  revision,
  wakeId: id,
  sequence: revision,
  sourceSeal: digest,
});
export const SongConnectionContentResultSchema = z.strictObject({
  text: z.string().max(16000),
  isError: z.boolean(),
  truncated: z.boolean(),
  incomplete: z.boolean().optional(),
  contentKinds: z.array(z.string().max(80)).max(16).optional(),
});
export const SongConnectionCatalogSchema = z.strictObject({
  serverName,
  revision,
  configRevision: digest,
  enabled: z.boolean(),
  partial: z.boolean(),
  observedAt: revision,
  tools: z.array(SongConnectionToolSchema).max(128),
  resources: z.array(SongConnectionResourceSchema).max(128).optional(),
});
export const SongConnectionActionStatusSchema = z.enum([
  "pending",
  "ready",
  "running",
  "result",
  "declined",
  "expired",
  "unknown",
]);
/**
 * COMPAT(songApprovalAnswers, ADR-0171): optional on the wire. A host sends these only to a client that
 * advertised `song_approval_answers`, and accepts `answer` only from one. `other` means not recognized,
 * never safe.
 */
export const SongConnectionActionKindSchema = z.enum([
  "pay",
  "delete",
  "send",
  "share",
  "post",
  "credential_change",
  "other",
]);
export const SongConnectionAnswerSchema = z.enum(["once", "conversation", "always"]);
export type SongConnectionAnswer = z.infer<typeof SongConnectionAnswerSchema>;
export const SongConnectionActionSummarySchema = z.strictObject({
  id,
  sequence: revision,
  digest,
  serverName,
  toolName,
  status: SongConnectionActionStatusSchema,
  createdAt: revision,
  expiresAt: revision,
});
export const SongConnectionActionSchema = SongConnectionActionSummarySchema.extend({
  target: SongConnectionTargetSchema,
  requestedBy: z.string().min(1).max(240),
  pageBindingRevision: revision,
  bindingRevision: revision,
  globalRevision: revision,
  specialistRevision: revision,
  catalogRevision: revision,
  configRevision: digest,
  requiresApproval: z.boolean(),
  /** Host-derived from the tool name; never stored. */
  kind: SongConnectionActionKindSchema.optional(),
  /** The answers a held action may be given, enforced by the host. Present only while it is pending. */
  answers: z.array(SongConnectionAnswerSchema).max(3).optional(),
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
  monitorEffect: SongConnectionMonitorEffectSchema.optional(),
  decidedBy: z.string().min(1).max(240).nullable(),
  result: SongConnectionContentResultSchema.nullable(),
  code: z.string().max(100).nullable(),
});
/**
 * COMPAT(songApprovalAnswers, ADR-0173): the Owner's standing answers for one Bot, optional on the wire.
 * Sent only to an Owner session whose client advertised `song_approval_answers_v1`; absent means the host
 * does not keep them or the client may not see them. `unavailable` means the saved list could not be read,
 * which is never shown as an empty list.
 */
export const SongConnectionStandingEntrySchema = z.strictObject({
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
export const SongConnectionStandingSchema = z.strictObject({
  entries: z.array(SongConnectionStandingEntrySchema).max(192),
  unavailable: z.boolean().optional(),
});
export const SongConnectionSnapshotSchema = z.strictObject({
  target: SongConnectionTargetSchema,
  binding: SongConnectionBindingSchema.nullable(),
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
        capabilities: SongConnectionCapabilitiesSchema.optional(),
        stale: z.boolean(),
      }),
    )
    .max(128),
  actions: z.array(SongConnectionActionSummarySchema).max(128),
  retiredThrough: revision,
  standing: SongConnectionStandingSchema.optional(),
});
const target = { target: SongConnectionTargetSchema };
export const SongConnectionsRequestSchema = z.discriminatedUnion("action", [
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
    operation: SongConnectionMonitorOperationSchema,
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
    answer: SongConnectionAnswerSchema.optional(),
  }),
  z.strictObject({ action: z.literal("retire_actions"), ...target, throughSequence: revision }),
  // COMPAT(songApprovalAnswers, ADR-0173): turn one standing answer off. Owner only; answers with a snapshot.
  z.strictObject({ action: z.literal("revoke_standing"), ...target, standingId: id }),
]);
export const SongConnectionsResultSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("monitor-source"), source: SongConnectionMonitorSourceSchema }),
  z.strictObject({ type: z.literal("snapshot"), snapshot: SongConnectionSnapshotSchema }),
  z.strictObject({ type: z.literal("catalog"), catalog: SongConnectionCatalogSchema }),
  z.strictObject({
    type: z.literal("tool"),
    tool: SongConnectionToolSchema,
    catalogRevision: revision,
    configRevision: digest,
    inputSchema: z.string().max(32768),
  }),
  z.strictObject({ type: z.literal("action"), action: SongConnectionActionSchema }),
  z.strictObject({
    type: z.literal("history"),
    actions: z.array(SongConnectionActionSummarySchema).max(256),
  }),
  z.strictObject({
    type: z.literal("binding-recovery"),
    target: SongConnectionTargetSchema,
    cleanup: z
      .strictObject({ bindingRevision: revision, pageBindingRevision: revision })
      .nullable(),
  }),
  z.strictObject({ type: z.literal("retired"), count: revision }),
  z.strictObject({ type: z.literal("unbound"), target: SongConnectionTargetSchema }),
]);
/**
 * COMPAT(songBotAccess, ADR-0360): the Owner's Bot connection settings for a whole computer, on the
 * existing connections request. Only a client that saw `server_info.features.songBotAccess` sends
 * these actions, so a previous-release peer never receives the added result.
 */
export const SongBotConnectionModeSchema = z.enum(["off", "ask", "allowed"]);
export const SongBotAccessRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("access_read") }),
  z.strictObject({
    action: z.literal("access_set_host"),
    expectedRevision: digest,
    mode: SongBotConnectionModeSchema,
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
    mode: SongBotConnectionModeSchema,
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
export interface SongBotAccessSnapshot {
  /** Opaque; a change made against an older view is refused. */
  revision: string;
  host: { mode: SongBotConnectionMode };
  connections: {
    name: string;
    transport: "http" | "sse" | "stdio";
    supported: boolean;
    allowed: boolean;
  }[];
  bots: {
    dotId: string;
    /** The Bot's own setting. The computer's setting still applies on top of it. */
    mode: SongBotConnectionMode;
    /** Connections this Bot has set up, and whether each is on for it. */
    connections: { name: string; enabled: boolean }[];
  }[];
}
export interface SongBotAccessResult {
  type: "bot-access";
  access: SongBotAccessSnapshot;
}
// Both type arguments: with only the output named, the input is `unknown` and the response payload
// that declares its input by name no longer accepts this schema.
export const SongBotAccessSnapshotSchema: z.ZodType<SongBotAccessSnapshot, SongBotAccessSnapshot> =
  z.strictObject({
    revision: digest,
    host: z.strictObject({ mode: SongBotConnectionModeSchema }),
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
          mode: SongBotConnectionModeSchema,
          connections: z.array(z.strictObject({ name: serverName, enabled: z.boolean() })).max(64),
        }),
      )
      .max(128),
  });
export const SongBotAccessResultSchema: z.ZodType<SongBotAccessResult, SongBotAccessResult> =
  z.strictObject({
    type: z.literal("bot-access"),
    access: SongBotAccessSnapshotSchema,
  });
export const isSongBotAccessRequest = (request: {
  action: string;
}): request is SongBotAccessRequest =>
  SongBotAccessRequestSchema.options.some((option) => option.shape.action.value === request.action);
export const SongConnectionsSessionRequestSchema = z.strictObject({
  type: z.literal("song.connections.request"),
  requestId: z.string().min(1).max(200),
  request: z.union([SongConnectionsRequestSchema, SongBotAccessRequestSchema]),
});
/** Declared by name for the same compiler limit (TS7056, ADR-0399). The wire shape is unchanged. */
export interface SongConnectionsSessionResponsePayload {
  requestId: string;
  result: SongConnectionsResult | SongBotAccessResult | null;
  error: string | null;
}
const SongConnectionsSessionResponsePayloadSchema: z.ZodType<
  SongConnectionsSessionResponsePayload,
  SongConnectionsSessionResponsePayload
> = z.strictObject({
  requestId: z.string().min(1).max(200),
  result: z.union([SongConnectionsResultSchema, SongBotAccessResultSchema]).nullable(),
  error: z.string().max(160).nullable(),
});
export interface SongConnectionsSessionResponseSchemaType extends z.ZodObject<
  {
    type: z.ZodLiteral<"song.connections.response">;
    payload: z.ZodType<
      SongConnectionsSessionResponsePayload,
      SongConnectionsSessionResponsePayload
    >;
  },
  z.core.$strict
> {}
export const SongConnectionsSessionResponseSchema: SongConnectionsSessionResponseSchemaType =
  z.strictObject({
    type: z.literal("song.connections.response"),
    payload: SongConnectionsSessionResponsePayloadSchema,
  });
export type SongConnectionTarget = z.infer<typeof SongConnectionTargetSchema>;
export type SongConnectionEnrollment = z.infer<typeof SongConnectionEnrollmentSchema>;
export type SongConnectionBinding = z.infer<typeof SongConnectionBindingSchema>;
export type SongConnectionTool = z.infer<typeof SongConnectionToolSchema>;
export type SongConnectionCatalog = z.infer<typeof SongConnectionCatalogSchema>;
export type SongConnectionAction = z.infer<typeof SongConnectionActionSchema>;
export type SongConnectionStandingEntry = z.infer<typeof SongConnectionStandingEntrySchema>;
export type SongConnectionSnapshot = z.infer<typeof SongConnectionSnapshotSchema>;
export type SongConnectionsRequest = z.infer<typeof SongConnectionsRequestSchema>;
export type SongConnectionsResult = z.infer<typeof SongConnectionsResultSchema>;
export type SongConnectionMonitorSource = z.infer<typeof SongConnectionMonitorSourceSchema>;
export type SongConnectionMonitorEffect = z.infer<typeof SongConnectionMonitorEffectSchema>;
export type SongConnectionMonitorOperation = z.infer<typeof SongConnectionMonitorOperationSchema>;
export type SongConnectionCapabilities = z.infer<typeof SongConnectionCapabilitiesSchema>;
export type SongConnectionContentResult = z.infer<typeof SongConnectionContentResultSchema>;
export type SongBotConnectionMode = z.infer<typeof SongBotConnectionModeSchema>;
export type SongBotAccessRequest = z.infer<typeof SongBotAccessRequestSchema>;
