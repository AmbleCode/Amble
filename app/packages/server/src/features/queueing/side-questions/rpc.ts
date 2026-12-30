import type { ActiveTurnBehavior } from "@getpaseo/protocol/messages";
import type {
  SendDirectPromptParams,
  sendPromptToAgent,
} from "../../../server/agent/agent-prompt.js";
import type { AmbleToolResult } from "../../../server/agent/tools/types.js";
import { ensureValidJson } from "../../../server/json-utils.js";

/** Existing send RPC composition, with its existing caller identity and output guard owner. */
export async function prepareAssistRpc(options: {
  params: SendDirectPromptParams;
  callerAgentId?: string;
  activeTurnBehavior?: ActiveTurnBehavior;
  send: typeof sendPromptToAgent;
  retain(result: AmbleToolResult, assertCurrent: () => void): void;
}): Promise<{ response?: AmbleToolResult; activeTurnBehavior?: ActiveTurnBehavior }> {
  const { params, callerAgentId } = options;
  if (typeof params.prompt === "string" && /^\s*\/(?:btw|busy)(?:\s|$)/u.test(params.prompt)) {
    const result = await options.send({
      ...params,
      source: callerAgentId ? { kind: "agent-message", agentId: callerAgentId } : undefined,
    });
    const response = {
      content: [],
      structuredContent: ensureValidJson({
        success: true,
        disposition:
          result.disposition === "dispatched" ? result.receipt.disposition : result.disposition,
        answer: "answer" in result ? result.answer : undefined,
        status: params.agentManager.getAgent(params.agentId)?.lifecycle ?? "idle",
      }),
    };
    if ("assertOutputCurrent" in result && result.assertOutputCurrent)
      options.retain(response, result.assertOutputCurrent);
    return { response };
  }
  let behavior = options.activeTurnBehavior;
  const saved =
    behavior === undefined
      ? await params.agentManager.agentAssists?.busyDefault(callerAgentId)
      : undefined;
  // No saved preference: an agent sender leaves the behavior open, so the message waits (Queue)
  // behind the running turn; a person interrupts. A saved Queue also stays open for dispatch.
  if (saved !== "queue" && !(saved === undefined && callerAgentId && behavior === undefined)) {
    behavior ??= saved ?? "interrupt";
  }
  return { activeTurnBehavior: behavior };
}
