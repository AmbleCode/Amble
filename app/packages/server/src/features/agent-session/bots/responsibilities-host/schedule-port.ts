import type { ScheduleRunOn, StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { AgentInitializationAdmission } from "../../../../server/agent/agent-manager.js";
import type { AgentRunOptions } from "../../../../server/agent/agent-sdk-types.js";
import type { AuthorizeScheduleRunCancellation } from "../../../../server/schedule/live-run-cancellation.js";
import type { ScheduleService } from "../../../../server/schedule/service.js";

export interface ScheduleResponsibilityLease {
  /** Trusted original-principal continuation metadata; never a wire schedule field. */
  runOptions?: Pick<AgentRunOptions, "restartPrincipalId" | "isRestartRecovery">;
  initializationAdmission: AgentInitializationAdmission;
  assertAdmissionCurrent(): Promise<void>;
  assertCanRun(): void;
  settled(outcome: "succeeded" | "failed"): Promise<void>;
  deferred?(): Promise<void>;
  release(): void;
}

export interface ScheduleResponsibilityAdmission {
  beforeClaim(schedule: StoredSchedule): Promise<"run" | "defer">;
  begin(schedule: StoredSchedule, runId: string): Promise<ScheduleResponsibilityLease>;
  failed?(schedule: StoredSchedule, runId: string): Promise<void>;
}

export interface ScheduleRunCancellationResult {
  status: "settled" | "not_current" | "unavailable" | "failed";
}

/**
 * The schedule operations Song responsibilities need. The base ScheduleService supplies list, inspect
 * and pause; the host composition adds the reserved-wake, admission and run-cancellation seams.
 */
export type ResponsibilityScheduleService = Pick<ScheduleService, "list" | "inspect" | "pause"> & {
  cancelRun(
    input: { id: string; runId: string },
    authorizeCurrentCaller?: AuthorizeScheduleRunCancellation,
  ): Promise<ScheduleRunCancellationResult>;
  reserveResponsibilityWake(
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
  ): Promise<StoredSchedule>;
  setResponsibilityAdmission(admission: ScheduleResponsibilityAdmission): void;
};
