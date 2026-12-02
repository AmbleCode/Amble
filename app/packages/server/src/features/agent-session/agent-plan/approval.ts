import { AGENT_PLAN_CODES, AgentPlanError, type AgentPlan } from "./plan.js";

export interface AgentPlanApproval {
  readonly planId: string;
  readonly planDigest: string;
  readonly changeIds: readonly string[];
  readonly commandIds: readonly string[];
}

function approvalRequired(): AgentPlanError {
  return new AgentPlanError(
    AGENT_PLAN_CODES.approvalRequired,
    "Review and approve the exact proposed changes before applying them.",
  );
}

export function assertPlanApproval(plan: AgentPlan, approval: AgentPlanApproval): void {
  if (
    !approval ||
    approval.planId !== plan.id ||
    approval.planDigest !== plan.digest ||
    !Array.isArray(approval.changeIds) ||
    !Array.isArray(approval.commandIds)
  )
    throw approvalRequired();
  const changeIds = new Set(approval.changeIds);
  const commandIds = new Set(approval.commandIds);
  if (
    changeIds.size !== approval.changeIds.length ||
    commandIds.size !== approval.commandIds.length ||
    (plan.changes.length > 0 && changeIds.size === 0) ||
    approval.changeIds.some((id) => !plan.changes.some((change) => change.id === id)) ||
    approval.commandIds.some((id) => !plan.commands.some((command) => command.id === id))
  )
    throw approvalRequired();
}
