import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type { AgentManager } from "../../../server/agent/agent-manager.js";

/** What the task-budget request needs from its Session. */
export interface TaskBudgetSessionContext {
  isCleanedUp(): boolean;
  allowsWorkspaceWrite(): boolean;
  agentManager(): Pick<AgentManager, "getTaskBudget" | "setTaskBudget">;
  emit(message: SessionOutboundMessage): void;
}

export async function handleTaskBudgetRequest(
  ctx: TaskBudgetSessionContext,
  msg: Extract<
    SessionInboundMessage,
    { type: "agent.task_budget.get.request" | "agent.task_budget.set.request" }
  >,
): Promise<void> {
  const assertCurrent = async () => {
    if (ctx.isCleanedUp() || !ctx.allowsWorkspaceWrite()) throw new Error("task_budget_denied");
  };
  try {
    await assertCurrent();
    const snapshot =
      msg.type === "agent.task_budget.set.request"
        ? await ctx.agentManager().setTaskBudget(msg.agentId, msg.limits, assertCurrent)
        : ctx.agentManager().getTaskBudget(msg.agentId);
    await assertCurrent();
    ctx.emit({
      type:
        msg.type === "agent.task_budget.set.request"
          ? "agent.task_budget.set.response"
          : "agent.task_budget.get.response",
      payload: { requestId: msg.requestId, agentId: msg.agentId, snapshot },
    });
  } catch (error) {
    const code =
      error instanceof Error && error.message === "task_budget_denied"
        ? "task_budget_denied"
        : "task_budget_unavailable";
    ctx.emit({
      type: "rpc_error",
      payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
    });
  }
}
