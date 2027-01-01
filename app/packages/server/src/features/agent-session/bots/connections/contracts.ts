import { z } from "zod";
import {
  StoredRuleCheckSchema,
  type BotsConnectionRuleContext,
  type BotsConnectionRuleCheckResult,
  type BotsConnectionRuleCheckAcknowledgement,
} from "./rule-checks.js";
import type { BotsRunAuditWriter } from "../run-audit/contracts.js";
import type { BotsAutoReview } from "../auto-review/contracts.js";
import type { BotsAccessPolicyPersistence } from "./access-policy.js";
import type { BotsStandingAnswers } from "./standing.js";
import type { McpServerConfig } from "@getpaseo/protocol/agent-types";
import {
  BotConnectionActionSchema,
  BotConnectionBindingSchema,
  BotConnectionCatalogSchema,
  BotConnectionToolSchema,
  type BotConnectionTarget,
  type BotConnectionMonitorSource,
  type BotConnectionContentResult,
  type BotConnectionMonitorEffect,
} from "@getpaseo/protocol/bot-connections";
import type { McpNetworkPolicy } from "../../../safety/mcp-network-admission/index.js";

export type BotsConnectionsCode =
  | "BOT_CONNECTIONS_DENIED"
  | "BOT_CONNECTIONS_INVALID"
  | "BOT_CONNECTIONS_CONFLICT"
  | "BOT_CONNECTIONS_UNAVAILABLE"
  | "BOT_CONNECTIONS_UNSUPPORTED"
  | "BOT_CONNECTIONS_LIMIT"
  | "BOT_CONNECTIONS_RETIRED"
  | "BOT_CONNECTIONS_CHANGED"
  | "BOT_CONNECTIONS_EXPIRED"
  | "BOT_CONNECTIONS_UNKNOWN"
  | "BOT_CONNECTIONS_AUTHENTICATION"
  | "BOT_CONNECTIONS_APPROVAL_REQUIRED";
export class BotsConnectionsError extends Error {
  constructor(readonly code: BotsConnectionsCode) {
    super(code);
    this.name = "BotConnectionsError";
  }
}
/** A connected app refused because the computer's plan does not include Connections. */
export class BotsConnectionsPlanError extends BotsConnectionsError {
  constructor() {
    super("BOT_CONNECTIONS_DENIED");
  }
}
export interface BotsConnectionsAccess {
  ownerId: string;
  /** Trusted stable device/principal identity; never copied from an RPC argument. */
  callerId: string;
  actor: "owner" | "agent";
  agentId?: string;
  authorize(): Promise<boolean>;
  /** Trusted host-only context; never accepted from an RPC/model request. */
  monitor?: BotsConnectionMonitorContext;
}
export interface BotsConnectionMonitorContext {
  responsibilityId: string;
  revision: number;
  wakeId: string;
  expiresAt: number;
  sources: BotConnectionMonitorSource[];
  /** Rechecks current responsibility revision, active canonical run and original authority. */
  authorize(): Promise<boolean>;
  /** Retained original/run/token/budget fence only; never an earlier source-write generation. */
  assertCurrent(): void;
  /** Host reviewed policy/current check annotation; never copied from tool or RPC input. */
  rule?: BotsConnectionRuleContext;
}
export interface BotsConnectionMonitorEffectState {
  nextSequence: number;
  receipts: Array<{
    effect: BotConnectionMonitorEffect;
    actionId: string;
    digest: string;
    status: string;
  }>;
}
/** Synchronous retained source/current-authority fence; never starts IO or reenters validation. */
export type BotsConnectionMonitorSourceGuard = () => void;
/** Host-only source rule collection/ack port; never register its arguments as an RPC/model schema. */
export interface BotsConnectionRuleGateway {
  checkRuleSources(
    access: BotsConnectionsAccess,
    context: BotsConnectionMonitorContext,
    signal?: AbortSignal,
  ): Promise<BotsConnectionRuleCheckResult>;
  acknowledgeRuleCheck(
    access: BotsConnectionsAccess,
    acknowledgement: BotsConnectionRuleCheckAcknowledgement,
  ): Promise<void>;
}
/** Inject only into host responsibility admission, never a model/RPC request adapter. */
export interface BotsConnectionsPrelaunchPort {
  validatePrelaunchMonitorSources(
    access: BotsConnectionsAccess,
    sources: BotConnectionMonitorSource[],
    /** Immutable base fence only: it must never invoke this returned source guard. */
    assertCurrent?: () => void,
  ): Promise<BotsConnectionMonitorSourceGuard>;
}
/** Only trusted prelaunch composition can construct this authority; never an RPC/tool argument. */
export interface BotsConnectionsReservationAccess {
  ownerId: string;
  callerId: string;
  actor: "owner";
  authorize(): Promise<boolean>;
  authorizePreparedWorkspace(target: BotConnectionTarget): Promise<boolean>;
}
const revision = z.number().int().safe().nonnegative();
const policy = z.strictObject({ enabled: z.boolean(), revision });
export const StoredCatalogSchema = BotConnectionCatalogSchema.extend({
  dotId: z.string().min(1).max(120),
  tools: z
    .array(
      BotConnectionToolSchema.extend({
        inputSchema: z.string().max(32768),
        approvalReviewed: z.boolean().optional(),
      }),
    )
    .max(128),
});
const CleanupRecoverySchema = z.strictObject({
  binding: BotConnectionBindingSchema,
  restoreRevision: revision,
  catalogs: z.array(StoredCatalogSchema).max(64),
  specialist: policy.extend({ dotId: z.string().min(1).max(120) }).nullable(),
});
export const BotsConnectionsStateSchema = z.strictObject({
  version: z.literal(1),
  epoch: z.string().uuid(),
  secret: z.string().regex(/^[a-f0-9]{64}$/),
  nextSequence: revision,
  retiredThrough: revision,
  nextBindingRevision: revision.optional(),
  retiredRanges: z.array(z.strictObject({ start: revision, end: revision })).max(257),
  global: policy,
  specialists: z.array(policy.extend({ dotId: z.string().min(1).max(120) })).max(64),
  bindings: z.array(BotConnectionBindingSchema).max(512),
  catalogs: z.array(StoredCatalogSchema).max(64),
  actions: z.array(BotConnectionActionSchema).max(256),
  cleanupRecoveries: z.array(CleanupRecoverySchema).max(16).default([]),
  /** Permanent monotonic replay fences. IDs are never recycled on compaction. */
  monitorCursors: z
    .array(
      z.strictObject({
        id: z.string().min(1).max(120),
        nextSequence: revision,
        retiredRuleRevision: revision.optional(),
      }),
    )
    .max(512)
    .default([]),
  ruleChecks: z.array(StoredRuleCheckSchema).max(128).default([]),
});
export type BotsConnectionsState = z.infer<typeof BotsConnectionsStateSchema>;
export type StoredCatalog = z.infer<typeof StoredCatalogSchema>;
export interface BotsConnectionsPersistence {
  load(ownerId: string): Promise<unknown | null>;
  /** If supplied, invoke the retained synchronous check at actual atomic commit with no await after it. */
  save(ownerId: string, state: BotsConnectionsState, assertCurrent?: () => void): Promise<void>;
  loadReservation(ownerId: string, agentId: string): Promise<BotConnectionTarget | null>;
  /** Immutable, exact scope. Existing bytes must match; never replace or delete a reservation. */
  reserve(ownerId: string, target: BotConnectionTarget): Promise<void>;
}
export interface BotsConnectionsPorts {
  /** null only for an ordinary turn. A recognized missing/revoked wake MUST throw/deny. */
  monitorContext?(agentId: string): Promise<BotsConnectionMonitorContext | null>;
  agentCeiling?(
    agentId: string,
  ): Promise<{ dotId: string; spaceIds: string[]; connectedApps: boolean } | null>;
  persistence: BotsConnectionsPersistence;
  /** ADR-0360: the Owner's restrictions for this computer. Absent means none. */
  accessPolicy?: BotsAccessPolicyPersistence;
  /**
   * Run audit. When present, a `started` row is written before the external call and the call does
   * not run if that write fails; a failed or errored call writes a second row.
   */
  audit?: BotsRunAuditWriter;
  /** Standing answers (ADR-0171). Without it only "Allow once" exists. */
  standing?: BotsStandingAnswers;
  /**
   * Smart auto-review (ADR-0160 Part B). Consulted only where a held connection
   * action would still ask the Owner. `approve` runs this one action; `deny` or `escalate` keeps
   * the Owner's card; a failure is an ordinary ask.
   */
  reviewer?: BotsAutoReview;
  /**
   * A write to a signed-in account (ADR-0439): every call waits for the Owner and is allowed once.
   * No Ask-first switch, standing answer or reviewer can let it run.
   */
  ownerOnly?(config: McpServerConfig): boolean;
  /** True when the plan does not include this server; hand-added servers never are. */
  planRefuses?(serverName: string, config: McpServerConfig): boolean;
  /** Actual host registry including host-only credentials. No caller-supplied config is accepted. */
  registrySnapshot(): { revision: string; servers: Record<string, McpServerConfig> };
  authorizeAgent(agentId: string): Promise<boolean>;
  getBinding(
    ownerId: string,
    agentId: string,
  ): Promise<(BotConnectionTarget & { revision: number; spaceIds: string[] }) | null>;
  /** Attests the *current* provider launch has no external native MCP bypass. */
  nativeMcpSuppressed(agentId: string): boolean | Promise<boolean>;
  /** Host-only original provider/managed launch qualification. No active session is required.
   * Missing or unqualified adapters fail closed before initialization. */
  prelaunchMcpQualified?(agentId: string): boolean | Promise<boolean>;
  cancelAgentRun(agentId: string): Promise<void>;
  now?: () => number;
  discover?: (
    config: McpServerConfig,
    check: () => void,
    signal: AbortSignal,
    authorize?: () => Promise<void | BotsConnectionMonitorSourceGuard>,
    network?: McpNetworkPolicy,
  ) => Promise<{
    tools: Array<{
      name: string;
      title?: string;
      description?: string;
      inputSchema: unknown;
      annotations?: { readOnlyHint?: boolean };
    }>;
    partial: boolean;
    resources?: Array<{ uri: string; name: string; mimeType?: string }>;
  }>;
  call?: (
    config: McpServerConfig,
    tool: string,
    args: Record<string, unknown>,
    check: () => void,
    signal: AbortSignal,
    authorize?: () => Promise<void | BotsConnectionMonitorSourceGuard>,
    network?: McpNetworkPolicy,
  ) => Promise<BotConnectionContentResult>;
  readResource?: (
    config: McpServerConfig,
    uri: string,
    check: () => void,
    signal: AbortSignal,
    authorize?: () => Promise<void | BotsConnectionMonitorSourceGuard>,
  ) => Promise<BotConnectionContentResult>;
}
