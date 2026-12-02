export const CLOUD_WORKSPACE_CODES = {
  DENIED: "CLOUD_WORKSPACE_DENIED",
  INVALID: "CLOUD_WORKSPACE_INVALID",
  NOT_FOUND: "CLOUD_WORKSPACE_NOT_FOUND",
  CONFLICT: "CLOUD_WORKSPACE_CONFLICT",
  QUOTA: "CLOUD_WORKSPACE_QUOTA",
  BUDGET: "CLOUD_WORKSPACE_BUDGET",
  BUSY: "CLOUD_WORKSPACE_BUSY",
  ACTIVE_TASKS: "CLOUD_WORKSPACE_ACTIVE_TASKS",
  WORKLOAD_UNKNOWN: "CLOUD_WORKSPACE_WORKLOAD_UNKNOWN",
  NOT_READY: "CLOUD_WORKSPACE_NOT_READY",
  RESULT_UNKNOWN: "CLOUD_WORKSPACE_RESULT_UNKNOWN",
  UNAVAILABLE: "CLOUD_WORKSPACE_UNAVAILABLE",
  STORAGE: "CLOUD_WORKSPACE_STORAGE",
  OWNERSHIP: "CLOUD_WORKSPACE_OWNERSHIP",
  RUNTIME_NOT_FOUND: "CLOUD_RUNTIME_NOT_FOUND",
  RUNNING_ALLOWANCE: "CLOUD_WORKSPACE_RUNNING_ALLOWANCE",
  STORAGE_ALLOWANCE: "CLOUD_WORKSPACE_STORAGE_ALLOWANCE",
  EGRESS_ALLOWANCE: "CLOUD_WORKSPACE_EGRESS_ALLOWANCE",
  METER_UNAVAILABLE: "CLOUD_WORKSPACE_METER_UNAVAILABLE",
  ENTITLEMENT: "CLOUD_WORKSPACE_ENTITLEMENT",
  ENTITLEMENT_UNAVAILABLE: "CLOUD_WORKSPACE_ENTITLEMENT_UNAVAILABLE",
} as const;

export type CloudWorkspaceErrorCode =
  (typeof CLOUD_WORKSPACE_CODES)[keyof typeof CLOUD_WORKSPACE_CODES];

const messages: Record<CloudWorkspaceErrorCode, string> = {
  CLOUD_WORKSPACE_DENIED: "Cloud computer access is not authorized.",
  CLOUD_WORKSPACE_INVALID: "The cloud computer request is invalid.",
  CLOUD_WORKSPACE_NOT_FOUND: "The cloud computer is unavailable in this project.",
  CLOUD_WORKSPACE_CONFLICT: "The cloud computer changed. Refresh before continuing.",
  CLOUD_WORKSPACE_QUOTA: "The cloud computer or storage limit has been reached.",
  CLOUD_WORKSPACE_BUDGET: "The cloud spending budget cannot cover this operation.",
  CLOUD_WORKSPACE_BUSY: "The cloud computer has an unfinished operation. Reconcile it first.",
  CLOUD_WORKSPACE_ACTIVE_TASKS:
    "The cloud computer has active work. Stop it explicitly before continuing.",
  CLOUD_WORKSPACE_WORKLOAD_UNKNOWN:
    "Active work could not be verified. The cloud computer was preserved.",
  CLOUD_WORKSPACE_NOT_READY: "The cloud computer has not verified its identity and health yet.",
  CLOUD_WORKSPACE_RESULT_UNKNOWN:
    "The provider result is unknown. Reconcile this operation before retrying.",
  CLOUD_WORKSPACE_UNAVAILABLE: "The cloud service is unavailable.",
  CLOUD_WORKSPACE_STORAGE: "Cloud operation storage is unavailable. Preserve it for recovery.",
  CLOUD_WORKSPACE_OWNERSHIP: "The provider resource could not be verified as this cloud computer.",
  CLOUD_RUNTIME_NOT_FOUND: "No checkpoint transfer is configured for this cloud computer.",
  CLOUD_WORKSPACE_RUNNING_ALLOWANCE:
    "The monthly running-time allowance is used. Active work can finish; new work starts next month.",
  CLOUD_WORKSPACE_STORAGE_ALLOWANCE:
    "Storage allowance reached. Your data is kept; no new or larger disk can be added.",
  CLOUD_WORKSPACE_EGRESS_ALLOWANCE:
    "The outbound data allowance is used. Your data is kept and running work is unchanged; a computer can start again as usage rolls off.",
  CLOUD_WORKSPACE_METER_UNAVAILABLE:
    "Monthly usage could not be read, so new work is paused. Existing work is unchanged.",
  CLOUD_WORKSPACE_ENTITLEMENT:
    "Amble Cloud is not active on this account. Existing computers and their data are kept; add Amble Cloud to create or start one.",
  CLOUD_WORKSPACE_ENTITLEMENT_UNAVAILABLE:
    "Amble Cloud access could not be verified, so new work is paused. Existing computers and their data are unchanged.",
};

export class CloudWorkspaceError extends Error {
  effect?: "not_dispatched";
  constructor(
    public readonly code: CloudWorkspaceErrorCode,
    public readonly operationId?: string,
  ) {
    super(messages[code]);
    this.name = "CloudWorkspaceError";
  }
}
