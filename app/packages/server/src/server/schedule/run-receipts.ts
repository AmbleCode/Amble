import type { ScheduleRun } from "@getpaseo/protocol/schedule/types";

/** Committed host metadata. This does not assert a provider turn was accepted. */
export interface ScheduleRunReceipt {
  readonly scheduleId: string;
  readonly runId: string;
  readonly agentId: string;
  readonly workspaceId: string | null;
  readonly scheduledFor: string;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly status: ScheduleRun["status"];
  /** Original stored diagnostic, for the injected owner's safe formatter. */
  readonly error: string | null;
}

export interface ScheduleRunReceiptRetryResult {
  attempted: number;
  failed: number;
  unavailable: number;
}

/** Never infer a historical workspace from the agent's current workspace. */
export function scheduleRunReceipt(
  scheduleId: string,
  run: ScheduleRun,
  status: ScheduleRun["status"] = run.status,
): ScheduleRunReceipt | null {
  if (!run.agentId || run.workspaceId === undefined) return null;
  return Object.freeze({
    scheduleId,
    runId: run.id,
    agentId: run.agentId,
    workspaceId: run.workspaceId,
    scheduledFor: run.scheduledFor,
    startedAt: run.startedAt,
    endedAt: status === "running" ? null : run.endedAt,
    status,
    error: status === "running" ? null : run.error,
  });
}
