import type {
  AgentManager,
  AgentTimelineFetchOptions,
  ManagedAgent,
  AgentTimelineFetchResult,
} from "../../../server/agent/agent-manager.js";
import type { TaskBudgetSnapshot } from "@getpaseo/protocol/task-budgets";
import type { RunEvidenceAdmissionBinding } from "../../verification/run-evidence-admission/index.js";
import type {
  RunEvidenceRecord,
  RunEvidenceScope,
  RunEvidenceSource,
  RunCheckFacts,
  RunReviewFacts,
} from "../../verification/run-evidence/index.js";
import type {
  ProviderCapability,
  ProviderCapabilityEvidence,
  ProviderConformanceReport,
  ProviderRuntimeIdentity,
} from "../../providers/provider-conformance/index.js";
import type { ProgressSnapshot } from "../../verification/progress-observer/index.js";

export interface EngineeringRuntimeAccess {
  computerId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  /** Exact currently authorized agent working directory, not a repository inference. */
  root: string;
  current(): boolean;
  authorize(): Promise<boolean>;
}
/**
 * The members beyond `getAgent`, `fetchTimeline` and `subscribe` are Amble AgentManager methods
 * (foreground-run, native-run identity, task budget, run-evidence admission). They are declared
 * here until the AgentManager hooks are wired; the wiring then passes the real manager.
 */
export type EngineeringRuntimeManager = Pick<AgentManager, "getAgent" | "subscribe"> & {
  fetchTimeline(
    id: string,
    options?: AgentTimelineFetchOptions,
  ): Promise<AgentTimelineFetchResult>;
  getCurrentForegroundRun(
    agentId: string,
  ): Readonly<{ clientMessageId: string; turnId: string | null }> | null;
  getSongRunIdentity(agentId: string): { runToken: string; turnId: string | null } | null;
  getTaskBudget(agentId: string): TaskBudgetSnapshot;
  readRunEvidenceAdmissionBinding?(
    scope: RunEvidenceScope,
    turn: Omit<RunEvidenceAdmissionBinding, "nativeRunToken">,
  ): RunEvidenceAdmissionBinding | null;
};
export interface EngineeringRuntimePorts extends EngineeringRuntimeAccess {
  manager: EngineeringRuntimeManager;
  /** Actual current authorized source/policy owner. Unreadable values must remain null. */
  source(): Promise<RunEvidenceSource>;
  /** Explicit inspection only: may establish a current advisory source observation lifetime. */
  refreshSource?(): Promise<RunEvidenceSource>;
  /** Existing observation invalidation generation; never an atomic filesystem guarantee. */
  sourceGeneration?(): number;
  /** Final synchronous source-generation fence, when the existing owner has one. */
  sourceCurrent?(source: RunEvidenceSource): boolean;
  /** Current explicitly observed source, invalidated by its owner on edits/configuration changes. */
  observedSource?(): RunEvidenceSource | null;
  /** Only actual execution/event receipts qualify historical source binding. */
  sourceAtRun?(
    runId: string,
    binding?: { nativeRunToken: string; nativeTurnId: string; clientMessageId: string | null },
  ): RunEvidenceSource | null;
  sourceAtEvent?(epoch: string, sequence: number, turnId?: string): RunEvidenceSource | null;
  checks?(scope: RunEvidenceScope): Promise<readonly RunCheckFacts[]>;
  reviews?(scope: RunEvidenceScope): Promise<readonly RunReviewFacts[]>;
  contextPlanId?(scope: RunEvidenceScope): string | null;
  diagnostic?: {
    /** Captures the original selection, including no selection, and its native binding. */
    capabilities(runtime: ProviderRuntimeIdentity): {
      capabilities: readonly ProviderCapability[];
      current(): boolean;
    };
    /** Existing authorized, loaded native API only. No launch/reconnect/inference. */
    read(
      scope: RunEvidenceScope,
      capability: ProviderCapability,
      runtime: ProviderRuntimeIdentity,
      assertCurrent: () => void,
      signal: AbortSignal,
    ): Promise<{
      evidence: readonly ProviderCapabilityEvidence[];
      /** Original selected connection/report proof, retained through final egress. */
      current(): boolean;
    }>;
  };
  now?(): Date;
}
export type EngineeringRuntimeInput =
  | { action: "run.inspect" }
  | { action: "provider.inspect" }
  | {
      action: "provider.diagnose";
      capability: ProviderCapability;
      expected: ProviderRuntimeIdentity;
    }
  | { action: "progress.inspect" };
export type EngineeringRuntimeResult =
  | { action: "run.inspect"; record: RunEvidenceRecord | null }
  | { action: "provider.inspect" | "provider.diagnose"; report: ProviderConformanceReport | null }
  | { action: "progress.inspect"; snapshot: ProgressSnapshot | null };
/** Host-only learning/evaluation lookup. Native run tokens never enter the wire result. */
export interface EngineeringRuntimeRunLookup {
  record: RunEvidenceRecord;
  nativeRunToken: string;
  nativeTurnId: string | null;
  taskCategory: string | null;
  elapsedMs: number | null;
}
export interface NativeRuntimeTarget {
  scope: RunEvidenceScope;
  agent: ManagedAgent;
  page: AgentTimelineFetchResult;
  request: Extract<
    AgentTimelineFetchResult["rows"][number]["item"],
    { type: "user_message" }
  > | null;
  requestId: string | null;
  requestTurnId: string | null;
  requestTimestamp: string | null;
  foregroundId: string | null;
  nativeRunToken: string | null;
  nativeTurnId: string | null;
  goalId: string | null;
  goalStatus: string | null;
  goalAuthority: "native" | "managed" | "unknown";
  intentTimestamp: number | null;
}
export class EngineeringRuntimeError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "EngineeringRuntimeError";
  }
}
