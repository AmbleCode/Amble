import { z } from "zod";
import {
  SongResponsibilitySchema,
  SongResponsibilityTargetSchema,
  SongResponsibilityReportSchema,
  type SongResponsibility,
  type SongResponsibilityTarget,
  type SongResponsibilityReport,
} from "@getpaseo/protocol/song-responsibilities";
import type { ScheduleRunOn } from "@getpaseo/protocol/schedule/types";
import type { AgentInitializationAdmission } from "../../../../server/agent/agent-manager.js";
import type {
  BotsConnectionRuleCheckResult,
  BotsConnectionRuleCheckAcknowledgement,
  BotsConnectionRuleContext,
} from "../connections/index.js";

const sourceRuleBaseline = z.strictObject({
  policyDigest: z.string().regex(/^[a-f0-9]{64}$/),
  comparisonVersion: z.literal(1),
  sources: z
    .array(
      z.strictObject({
        slot: z.string().min(1).max(160),
        seal: z.string().min(1).max(2000),
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .min(1)
    .max(8),
});
const sourceRuleCheckpoint = z.strictObject({
  id: z.string().min(1).max(200),
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  kind: z.enum(["initial-baseline", "unchanged", "changed"]),
  triggerId: z.string().min(1).max(200).nullable(),
  check: z.strictObject({
    responsibilityId: z.string().min(1),
    revision: z.number().int().positive(),
    wakeId: z.string().min(1),
    runId: z.string().min(1),
    policyDigest: z.string().regex(/^[a-f0-9]{64}$/),
    checkId: z.string().min(1),
  }),
  observations: z
    .array(
      z.strictObject({
        slot: z.string().min(1),
        sourceSeal: z.string().min(1),
        actionId: z.string().min(1),
        effectSequence: z.number().int().safe().positive(),
        fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .min(1)
    .max(8),
  completion: z
    .strictObject({ id: z.string().min(1), digest: z.string().regex(/^[a-f0-9]{64}$/) })
    .nullable(),
  acknowledged: z.boolean(),
});
export type BotsSourceRuleCheckpoint = z.infer<typeof sourceRuleCheckpoint>;

export class BotsResponsibilityError extends Error {
  constructor(
    readonly code:
      | "SONG_RESPONSIBILITY_DENIED"
      | "SONG_RESPONSIBILITY_INVALID"
      | "SONG_RESPONSIBILITY_CONFLICT"
      | "SONG_RESPONSIBILITY_STALE"
      | "SONG_RESPONSIBILITY_LIMIT"
      | "SONG_RESPONSIBILITY_RETIRED"
      | "SONG_RESPONSIBILITY_UNKNOWN"
      | "SONG_RESPONSIBILITY_UNAVAILABLE"
      | "SONG_RESPONSIBILITY_DEFERRED"
      | "SONG_RESPONSIBILITY_PRIVATE_UNAVAILABLE",
  ) {
    super(code);
    this.name = "SongResponsibilityError";
  }
}
/** Authenticated composition supplies these callbacks. RPC/tool arguments never contain them. */
export interface BotsResponsibilityAccess {
  ownerId: string;
  actor: "owner" | "agent";
  agentId?: string;
  /** Negotiated host-only presentation contract, never authority supplied by RPC input. */
  sourceRulesSupported?: boolean;
  authorize(): Promise<boolean>;
  /** Synchronous current device/session/owner fence, checked at atomic writes and effects. */
  assertCurrent(): void;
}
const id = z.string().min(1).max(512);
const counter = z.number().int().safe().nonnegative();
const digest = z.string().regex(/^[a-f0-9]{64}$/);
export const BotsResponsibilityAuthoritySchema = z.strictObject({
  ownerId: id,
  principalId: id,
  kind: z.literal("durable_owner"),
  target: SongResponsibilityTargetSchema,
  provider: id,
  model: id.nullable(),
  /** Stable exact approved project/placement identity, never an inferred current directory. */
  executionPlacement: id,
  grantRevision: id,
});
export type BotsResponsibilityAuthority = z.infer<typeof BotsResponsibilityAuthoritySchema>;
export const StoredResponsibilitySchema = SongResponsibilitySchema.extend({
  authority: BotsResponsibilityAuthoritySchema,
  pendingNextWakeAt: z.iso.datetime({ offset: true }).nullable(),
  reportedWakeId: id.nullable(),
  supersededScheduleId: id.nullable(),
  supersededRunId: id.nullable(),
  sourceRuleState: z
    .strictObject({
      policyDigest: digest,
      baseline: sourceRuleBaseline.nullable(),
      unchangedCount: counter,
      activeCheck: z
        .strictObject({ checkId: id, startedAt: counter, deadlineAt: counter })
        .nullable(),
      checkpoint: sourceRuleCheckpoint.nullable(),
    })
    .optional(),
});
export type StoredResponsibility = z.infer<typeof StoredResponsibilitySchema>;
export const BotsResponsibilityStateSchema = z.strictObject({
  version: z.literal(1),
  requestHighWater: counter,
  records: z.array(StoredResponsibilitySchema).max(128),
  receipts: z
    .array(
      z.strictObject({
        requestId: z.string().regex(/^[1-9][0-9]{0,14}$/),
        digest,
        recordId: id,
        actor: id,
        target: SongResponsibilityTargetSchema,
        status: z.enum(["prepared", "committed"]),
        /** Cleanup provenance permits a redacted receipt without disclosing a private record. */
        controlAction: z.enum(["pause", "complete"]).optional(),
      }),
    )
    .max(256),
  outbox: z
    .array(
      z.strictObject({
        id,
        recordId: id,
        revision: counter,
        runId: id,
        digest,
        report: SongResponsibilityReportSchema,
        attention: z.boolean(),
        phase: z.enum(["pending", "blocked", "delivered"]),
        blockedCode: z.string().max(100).optional(),
      }),
    )
    .max(256),
});
export type BotsResponsibilityState = z.infer<typeof BotsResponsibilityStateSchema>;
export type BotsResponsibilityUpdate = BotsResponsibilityState["outbox"][number];
export const BotsResponsibilityFenceSchema = z.strictObject({
  revision: counter,
  requestId: z.string().regex(/^[1-9][0-9]{0,14}$/),
  digest,
  desiredState: z.enum(["paused", "complete"]),
});
export const BotsResponsibilityFencesSchema = z
  .record(id, BotsResponsibilityFenceSchema)
  .refine((value) => Object.keys(value).length <= 128);
export type BotsResponsibilityFences = z.infer<typeof BotsResponsibilityFencesSchema>;
export interface BotsResponsibilityPersistence {
  load(ownerId: string): Promise<unknown | null>;
  save(ownerId: string, state: BotsResponsibilityState, assertCurrent: () => void): Promise<void>;
  loadFences(ownerId: string): Promise<unknown | null>;
  fence(
    ownerId: string,
    id: string,
    fence: z.infer<typeof BotsResponsibilityFenceSchema>,
  ): Promise<void>;
}
export interface BotsResponsibilityWakeContext {
  responsibilityId: string;
  revision: number;
  wakeId: string;
  scheduleId: string;
  runId: string;
  target: SongResponsibilityTarget;
  expiresAt: number;
  sources: SongResponsibility["sourceCeiling"];
  rule?: BotsConnectionRuleContext;
  /** Current responsibility/run/original authority. The gateway intersects sources separately. */
  authorize(): Promise<boolean>;
  /** Retained lifecycle fence; after run observation it also checks the exact live canonical run. */
  assertCurrent(): void;
}
export interface BotsResponsibilityWakeLease {
  initializationAdmission: AgentInitializationAdmission;
  assertAdmissionCurrent(): Promise<void>;
  assertCanRun(): void;
  /** Observe canonical settlement; never infer objective completion from it. */
  settled(outcome: "succeeded" | "failed"): Promise<void>;
  deferred(): Promise<void>;
  release(): void;
}
export interface BotsResponsibilityPorts {
  serverId: string;
  persistence: BotsResponsibilityPersistence;
  /** Recognize only typed source/runtime access exceptions, never message-matched arbitrary errors. */
  isPrivateAccessDenial?(error: unknown): boolean;
  /** Existing owner/principal/placement/native initialization owner. No providers start here. */
  resolveAuthority(
    access: BotsResponsibilityAccess,
    target: SongResponsibilityTarget,
  ): Promise<{
    snapshot: BotsResponsibilityAuthority;
    assertCurrent(): void;
    initializationAdmission: AgentInitializationAdmission;
  }>;
  /** Host-only durable owner re-resolution after restart; a session-only principal must return null. */
  ownerAccess(ownerId: string): Promise<BotsResponsibilityAccess | null>;
  /** Real sourced hosts return an exact-grant/expiry guard. The immutable base
   * fence may be retained; it never calls the returned source guard. */
  assertSources(
    access: BotsResponsibilityAccess,
    record: SongResponsibility,
    assertCurrent: () => void,
  ): Promise<void | (() => void)>;
  /** Host-owned actual current-wake source receipts. A model's coverage flag/evidence is not proof. */
  assertReport(
    access: BotsResponsibilityAccess,
    record: SongResponsibility,
    context: BotsResponsibilityWakeContext,
    report: SongResponsibilityReport,
    assertCurrent: () => void,
  ): Promise<void>;
  /** Only installed host composition can supply the receipt-backed rule gateway. */
  sourceRules?: {
    check(
      access: BotsResponsibilityAccess,
      context: BotsResponsibilityWakeContext,
      signal?: AbortSignal,
    ): Promise<BotsConnectionRuleCheckResult>;
    acknowledge(
      access: BotsResponsibilityAccess,
      receipt: BotsConnectionRuleCheckAcknowledgement,
    ): Promise<void>;
  };
  schedule: {
    reserve(
      input: {
        id: string;
        requestDigest: string;
        agentId: string;
        at: string;
        /** COMPAT(botRunTarget): optional; absent is this computer. */
        runOn?: ScheduleRunOn;
        prompt: string;
      },
      assertCurrent: () => void,
    ): Promise<void>;
    inspect(id: string): Promise<{
      id: string;
      agentId: string;
      at: string;
      runs: Array<{ id: string; status: "running" | "succeeded" | "failed" }>;
    } | null>;
    pause(id: string): Promise<void>;
    stopRun?(scheduleId: string, runId: string): Promise<"stopped" | "not_current" | "failed">;
  };
  /** Current canonical foreground run. Never use last run or a caller-supplied run identity. */
  currentRun(agentId: string): { runId: string } | null;
  targetForAgent(agentId: string): Promise<SongResponsibilityTarget | null>;
  readiness(agentId: string): Promise<"ready" | "busy" | "pending_input" | "unavailable">;
  delivery: {
    /** Existing inert history append + attention/preferences owner, idempotent by exact update id/digest.
     * Must invoke both fences after every await and at each committed history/attention boundary.
     * Lost acknowledgments reconcile committed rows, never generate another prompt/update identity. */
    deliver(
      record: SongResponsibility,
      update: BotsResponsibilityUpdate,
      assertAdmissionCurrent: () => Promise<void>,
      assertCurrent: () => void,
    ): Promise<void>;
  };
  now?: () => number;
  newId?: () => string;
}
export interface BotsResponsibilityReportRequest {
  id: string;
  expectedRevision: number;
  requestId: string;
  report: SongResponsibilityReport;
}
/** Model tool result, not a new owner RPC result or a private persistence representation. */
export interface BotsSourceRuleCheckResult {
  type: "source_check";
  record: SongResponsibility;
  checkId: string;
  decision: "initial-baseline" | "unchanged" | "changed";
  triggerId: string | null;
  observations: Array<{
    slot: string;
    result: BotsConnectionRuleCheckResult["observations"][number]["result"];
  }>;
}
